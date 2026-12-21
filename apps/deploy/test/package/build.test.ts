import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Layer } from "effect"
import { parseEnvFile } from "../../src/config/env-file.ts"
import { validateNasConfig } from "../../src/config/nas-config.ts"
import { preparePackage } from "../../src/package/assemble.ts"
import { repositoryRoot, source } from "../../src/paths.ts"
import { config } from "../../src/settings.ts"
import { nasSettings } from "../support/nas-settings.ts"
import { secretValues, writeArchive } from "../support/package-fixture.ts"
import { terminal } from "../support/terminal.ts"

// docker and git are stub commands on PATH: they record their arguments and answer like the real tools.
const stubs = mkdtempSync(join(tmpdir(), "deploy-stubs-"))
const log = join(stubs, "calls.log")
const fixture = join(stubs, "fixture.tar")
writeFileSync(join(stubs, "docker"), `#!/bin/sh
printf 'docker %s\\n' "$*" >> "${log}"
if [ "$1" = image ]; then echo "$STUB_PLATFORM"; fi
if [ "$1" = save ]; then cp "${fixture}" "$5"; fi
`)
writeFileSync(join(stubs, "git"), `#!/bin/sh
printf 'git %s\\n' "$*" >> "${log}"
if [ "$1" = rev-parse ]; then echo abc1234; fi
if [ "$1" = status ]; then echo "$STUB_STATUS"; fi
`)
chmodSync(join(stubs, "docker"), 0o755)
chmodSync(join(stubs, "git"), 0o755)
process.env.PATH = `${stubs}${delimiter}${process.env.PATH ?? ""}`

function settings(platform: string) {
  const directory = mkdtempSync(join(tmpdir(), "nas-build-"))
  writeFileSync(join(directory, config.output.tailscaleEnv), `TS_AUTHKEY=${secretValues.tailscale}\n`, { mode: config.output.secretMode })
  const result = validateNasConfig(parseEnvFile(nasSettings({ PACKAGE_DIR: directory, PLATFORM: platform })).values)
  if (result._tag === "Invalid") throw new Error(JSON.stringify(result.problems))
  return result.config
}

const run = (platform: string, inspected: string, status: string) => {
  writeFileSync(log, "")
  process.env.STUB_PLATFORM = inspected
  process.env.STUB_STATUS = status
  const nas = settings(platform)
  return Effect.exit(preparePackage(nas, true).pipe(Effect.provide(Layer.mergeAll(BunServices.layer, terminal([]).layer))))
    .pipe(Effect.map((exit) => ({ exit, nas, calls: readFileSync(log, "utf8").trim().split("\n") })))
}

describe("packaging with a build", () => {
  it.effect("builds both images for PLATFORM, checks them, saves one archive and tags it by date and commit", () => Effect.gen(function* () {
    // The test clock starts at the epoch, so the date part is fixed.
    const tag = "19700101-abc1234"
    writeArchive(fixture, [{ tag: `review-desk:${tag}`, platform: "linux/arm64" }, { tag: `review-desk-backup:${tag}`, platform: "linux/arm64" }])
    const { exit, nas, calls } = yield* run("linux/arm64", "linux/arm64", "")
    expect(Exit.isSuccess(exit)).toBe(true)
    const archive = join(nas.PACKAGE_DIR, config.output.images)
    expect(calls).toEqual([
      "git rev-parse --short=7 HEAD",
      "git status --porcelain",
      `docker buildx build --platform linux/arm64 --build-arg BUN_IMAGE=${nas.BUN_IMAGE} -f ${source("dockerfile")} --load -t review-desk:${tag} ${repositoryRoot}`,
      `docker buildx build --platform linux/arm64 --build-arg RESTIC_BASE_IMAGE=${nas.RESTIC_BASE_IMAGE} -f ${source("backupDockerfile")} --load -t review-desk-backup:${tag} ${source("backupDockerfile").replace(/\/Dockerfile$/, "")}`,
      `docker image inspect --platform linux/arm64 --format {{.Os}}/{{.Architecture}} review-desk:${tag}`,
      `docker image inspect --platform linux/arm64 --format {{.Os}}/{{.Architecture}} review-desk-backup:${tag}`,
      `docker save --platform linux/arm64 -o ${archive} review-desk:${tag} review-desk-backup:${tag}`,
    ])
    expect(readFileSync(join(nas.PACKAGE_DIR, config.output.tag), "utf8")).toBe(`${tag}\n`)
    expect(readFileSync(join(nas.PACKAGE_DIR, config.output.compose), "utf8")).toContain(`image: review-desk:${tag}`)
  }))

  it.effect("marks a tag dirty when the checkout has uncommitted changes", () => Effect.gen(function* () {
    const tag = "19700101-abc1234-dirty"
    writeArchive(fixture, [{ tag: `review-desk:${tag}`, platform: "linux/amd64" }, { tag: `review-desk-backup:${tag}`, platform: "linux/amd64" }])
    const { exit, nas } = yield* run("linux/amd64", "linux/amd64", " M apps/deploy/src/main.ts")
    expect(Exit.isSuccess(exit)).toBe(true)
    expect(readFileSync(join(nas.PACKAGE_DIR, config.output.tag), "utf8")).toBe(`${tag}\n`)
  }))

  it.effect("stops before saving when the built image has another platform", () => Effect.gen(function* () {
    const { exit, calls } = yield* run("linux/amd64", "linux/arm64", "")
    expect(Exit.isFailure(exit)).toBe(true)
    expect(calls.some((call) => call.startsWith("docker save"))).toBe(false)
  }))
})
