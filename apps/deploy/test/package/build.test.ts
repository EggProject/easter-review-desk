import { config, deploymentLayer, deployRoot, repositoryRoot, source } from "../../src/operations.ts"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { describe, expect, it } from "@effect/vitest"
import { Cause, Effect, Exit, Layer } from "effect"
import { parseEnvFile, validateNasConfig } from "@easter-review-desk/deployment-settings/deployment-settings"
import { imageBuild, withTagReservation } from "@easter-review-desk/image-build/image-build"
import { scenario, signIn } from "../support/deploy-run.ts"
import { nasSettings } from "../support/nas-settings.ts"
import { imageArchive } from "../support/package-fixture.ts"
import { stubCalls, stubTools, type StubAnswers } from "../support/stubs.ts"
import { terminal } from "../support/terminal.ts"

const settings = (platform: string) => {
  const result = validateNasConfig(config, parseEnvFile(nasSettings({ PLATFORM: platform })).values)
  if (result._tag === "Invalid") throw new Error(JSON.stringify(result.problems))
  return result.config
}

const run = (platform: string, inspected: string, status: string, archived: string, build?: StubAnswers["build"]) => {
  stubTools({ platform: inspected, archive: archived, status, build })
  const folder = mkdtempSync(join(tmpdir(), "nas-build-"))
  const report = terminal([])
  return Effect.exit(imageBuild.preparePackage(settings(platform), folder).pipe(Effect.provide(Layer.mergeAll(BunServices.layer, deploymentLayer, report.layer))))
    .pipe(Effect.map((exit) => ({ exit, folder, calls: stubCalls(), lines: report.lines })))
}

describe("the image build check", () => {
  const check = (build?: StubAnswers["build"]) => {
    stubTools({ platform: "linux/amd64", archive: "", build })
    const { status, stdout, stderr } = spawnSync(process.execPath, ["src/build-images.ts"], { cwd: deployRoot, encoding: "utf8", env: process.env })
    return { status, output: stdout + stderr, calls: stubCalls() }
  }

  it.effect("builds both images with the installer's flags and removes them without saving", () => Effect.sync(() => {
    const { status, output, calls } = check()
    expect(status, output).toBe(0)
    const nas = settings("linux/amd64")
    expect(calls.filter(call => call.startsWith("docker buildx build "))
      .map(call => call.replace(/ --builder \S+ --label \S+/, "").replace(/:check-[a-f0-9-]+ /, ":check "))).toEqual([
      `docker buildx build --platform linux/amd64 --build-arg BUN_IMAGE=${nas.BUN_IMAGE} -f ${source("dockerfile")} --load -t review-desk:check ${repositoryRoot}`,
      `docker buildx build --platform linux/amd64 --build-arg RESTIC_BASE_IMAGE=${nas.RESTIC_BASE_IMAGE} -f ${source("backupDockerfile")} --load -t review-desk-backup:check ${source("backupDockerfile").replace(/\/Dockerfile$/, "")}`,
    ])
    expect(calls.some(call => call.startsWith("docker save"))).toBe(false)
    expect(calls.filter(call => call.startsWith("docker image rm "))).toHaveLength(2)
    expect(calls.at(-1)).toMatch(/^docker buildx rm rd-/)
  }))

  it.effect("uses the same Dockerfiles, contexts, arguments and target platform in CI and installation", () => Effect.gen(function* () {
    const checked = check()
    expect(checked.status, checked.output).toBe(0)
    yield* scenario({ answers: [...signIn, "", ""] }).run
    const installed = stubCalls()
    const builds = (calls: readonly string[]) => calls.filter(call => call.startsWith("docker buildx build ")).map(call =>
      call.replace(/--builder (rd-[a-f0-9-]+) --label org\.eggproject\.review-desk\.build=\1 /, "--builder builder --label owner ").replace(/:(check-[a-f0-9-]+|19700101-abc1234) /, ":tag "))
    expect(builds(checked.calls)).toHaveLength(2)
    expect(builds(checked.calls)).toEqual(builds(installed))
    expect(installed.some(call => call.startsWith("docker save "))).toBe(true)
  }))

  it.effect("inspects the NAS without running Git or Docker", () => Effect.gen(function* () {
    yield* scenario({ check: true, noEngine: true }).run
    expect(stubCalls()).toEqual([])
  }))

  it.effect("fails and releases its builder when an image does not build", () => Effect.sync(() => {
    const { status, calls } = check("partial")
    expect(status).toBe(1)
    expect(calls.at(-1)).toMatch(/^docker buildx rm rd-/)
  }))
})

describe("packaging with a build", () => {
  it.effect("builds both images for PLATFORM, checks them, saves one archive and tags it by date and commit", () => Effect.gen(function* () {
    // The test clock starts at the epoch, so the date part is fixed.
    const tag = "19700101-abc1234"
    const { exit, folder, calls } = yield* run("linux/arm64", "linux/arm64", "", imageArchive([`review-desk:${tag}`, `review-desk-backup:${tag}`], "linux/arm64"))
    expect(Exit.isSuccess(exit)).toBe(true)
    const nas = settings("linux/arm64")
    const builder = calls.find(line => line.startsWith("docker buildx create "))?.split(" ").at(-1)
    if (!builder) throw new Error("Missing builder name")
    expect(builder).toMatch(/^rd-[a-f0-9-]+$/)
    const volumeName = "rd-nas-" + tag
    const inspect = `docker volume inspect --format {{index .Labels "org.eggproject.review-desk.build"}} ${volumeName}`
    const flags = `--builder ${builder} --label org.eggproject.review-desk.build=${builder}`
    expect(calls).toEqual([
      "git rev-parse --short=7 HEAD",
      "git status --porcelain",
      expect.stringMatching(/^docker volume create --label org\.eggproject\.review-desk\.build=rd-[a-f0-9-]+ rd-nas-19700101-abc1234$/),
      inspect,
      `docker image ls --quiet --filter reference=review-desk:${tag}`,
      `docker image ls --quiet --filter reference=review-desk-backup:${tag}`,
      `docker buildx create --driver docker-container --driver-opt default-load=true --name ${builder}`,
      `docker buildx build ${flags} --platform linux/arm64 --build-arg BUN_IMAGE=${nas.BUN_IMAGE} -f ${source("dockerfile")} --load -t review-desk:${tag} ${repositoryRoot}`,
      `docker buildx build ${flags} --platform linux/arm64 --build-arg RESTIC_BASE_IMAGE=${nas.RESTIC_BASE_IMAGE} -f ${source("backupDockerfile")} --load -t review-desk-backup:${tag} ${source("backupDockerfile").replace(/\/Dockerfile$/, "")}`,
      `docker image inspect --platform linux/arm64 --format {{.Os}}/{{.Architecture}} review-desk:${tag}`,
      `docker image inspect --platform linux/arm64 --format {{.Os}}/{{.Architecture}} review-desk-backup:${tag}`,
      ...["review-desk", "review-desk-backup"].map(name =>
        `docker image ls --quiet --filter reference=${name}:${tag} --filter label=org.eggproject.review-desk.build=${builder}`),
      `docker save --platform linux/arm64 -o ${join(folder, config.output.images)} review-desk:${tag} review-desk-backup:${tag}`,
      ...["review-desk", "review-desk-backup"].flatMap(name => [
        `docker image ls --quiet --filter reference=${name}:${tag} --filter label=org.eggproject.review-desk.build=${builder}`,
        `docker image rm --no-prune ${name}:${tag}`,
      ]),
      `docker buildx rm ${builder}`,
      inspect,
      `docker volume rm ${volumeName}`,
    ])
    expect(readFileSync(join(folder, config.output.compose), "utf8")).toContain(`image: review-desk:${tag}`)
  }))

  it.effect("marks a tag dirty when the checkout has uncommitted changes", () => Effect.gen(function* () {
    const tag = "19700101-abc1234-dirty"
    const { exit, folder } = yield* run("linux/amd64", "linux/amd64", " M apps/deploy/src/main.ts",
      imageArchive([`review-desk:${tag}`, `review-desk-backup:${tag}`], "linux/amd64"))
    expect(Exit.isSuccess(exit)).toBe(true)
    expect(readFileSync(join(folder, config.output.compose), "utf8")).toContain(`image: review-desk:${tag}`)
  }))

  it.effect("stops before saving when the built image has another platform", () => Effect.gen(function* () {
    const { exit, calls } = yield* run("linux/amd64", "linux/arm64", "", imageArchive([], "linux/amd64"))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(calls.some((call) => call.startsWith("docker save"))).toBe(false)
  }))

  it.effect("leaves an existing release tag untouched", () => Effect.gen(function* () {
    const { exit, calls } = yield* run("linux/amd64", "linux/amd64", "", "", "existing")
    expect(Exit.isFailure(exit)).toBe(true)
    expect(calls.filter(line => line.startsWith("docker ") && !line.startsWith("docker volume "))).toEqual(["docker image ls --quiet --filter reference=review-desk:19700101-abc1234"])
  }))

  it.effect.each(["volume", "create"] as const)("releases a partially created %s", build => Effect.gen(function* () {
    const { exit, calls } = yield* run("linux/amd64", "linux/amd64", "", "", build)
    expect(Exit.isFailure(exit)).toBe(true)
    expect(calls.at(-1)).toBe("docker volume rm rd-nas-19700101-abc1234")
    expect(calls.filter(line => line.startsWith("docker buildx rm "))).toHaveLength(build === "volume" ? 0 : 1)
    expect(calls.some(line => line.startsWith("docker image rm "))).toBe(false)
  }))

  it.effect("preserves a concurrent package's reservation until the first consumer is interrupted", () => Effect.gen(function* () {
    stubTools({ platform: "", archive: "" })
    const nested = withTagReservation("shared", Effect.gen(function* () {
      const conflict = yield* Effect.flip(withTagReservation("shared", Effect.die("unexpected second consumer")))
      expect(conflict._tag).toBe("TagReserved")
      expect(stubCalls().some(line => line.startsWith("docker volume rm "))).toBe(false)
      return yield* Effect.interrupt
    }))
    const exit = yield* Effect.exit(nested.pipe(Effect.provide(Layer.mergeAll(BunServices.layer, deploymentLayer, terminal([]).layer))))
    expect(Exit.hasInterrupts(exit)).toBe(true)
    expect(stubCalls().filter(line => line.startsWith("docker volume rm "))).toEqual(["docker volume rm rd-nas-shared"])
  }))

  it.effect("reports the original build error and each failed tag removal", () => Effect.gen(function* () {
    const { exit, calls, lines } = yield* run("linux/amd64", "linux/amd64", "", "", "both")
    if (Exit.isSuccess(exit)) throw new Error("Expected build and cleanup to fail")
    expect(Cause.pretty(exit.cause)).toContain("7 kóddal kilépett")
    expect(Cause.pretty(exit.cause)).toContain("8 kóddal kilépett")
    const builder = calls.find(line => line.startsWith("docker buildx create "))?.split(" ").at(-1)
    if (!builder) throw new Error("Missing builder name")
    expect(lines.filter(line => line.startsWith("A takarítás sikertelen"))).toEqual([
      `A takarítás sikertelen: review-desk:19700101-abc1234 (${builder})`,
      `A takarítás sikertelen: review-desk-backup:19700101-abc1234 (${builder})`,
    ])
    expect(calls.at(-1)).toBe("docker volume rm rd-nas-19700101-abc1234")
  }))

  it.effect.each(["partial", "cleanup", "replaced"] as const)("releases the private builder after %s", build => Effect.gen(function* () {
    const { exit, calls } = yield* run("linux/amd64", "linux/amd64", "", imageArchive([], "linux/amd64"), build)
    expect(Exit.isFailure(exit)).toBe(true)
    const builder = calls.find(line => line.startsWith("docker buildx create "))?.split(" ").at(-1)
    expect(builder).toBeDefined()
    if (build === "replaced") expect(calls.some(call => call.startsWith("docker save"))).toBe(false)
    expect(calls.at(-3)).toBe(`docker buildx rm ${builder ?? ""}`)
    expect(calls.at(-1)).toBe("docker volume rm rd-nas-19700101-abc1234")
    expect(calls.filter(line => line.startsWith("docker image rm "))).toHaveLength(build === "replaced" ? 0 : 2)
  }))
})
