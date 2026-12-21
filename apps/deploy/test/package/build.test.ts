import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Layer } from "effect"
import { parseEnvFile } from "../../src/config/env-file.ts"
import { validateNasConfig } from "../../src/config/nas-config.ts"
import { preparePackage } from "../../src/package/assemble.ts"
import { repositoryRoot, source } from "../../src/paths.ts"
import { config } from "../../src/settings.ts"
import { nasSettings } from "../support/nas-settings.ts"
import { imageArchive } from "../support/package-fixture.ts"
import { stubCalls, stubTools } from "../support/stubs.ts"
import { terminal } from "../support/terminal.ts"

const settings = (platform: string) => {
  const result = validateNasConfig(parseEnvFile(nasSettings({ PLATFORM: platform })).values)
  if (result._tag === "Invalid") throw new Error(JSON.stringify(result.problems))
  return result.config
}

const run = (platform: string, inspected: string, status: string, archived: string) => {
  stubTools({ platform: inspected, archive: archived, status })
  const folder = mkdtempSync(join(tmpdir(), "nas-build-"))
  return Effect.exit(preparePackage(settings(platform), folder).pipe(Effect.provide(Layer.mergeAll(BunServices.layer, terminal([]).layer))))
    .pipe(Effect.map((exit) => ({ exit, folder, calls: stubCalls() })))
}

describe("packaging with a build", () => {
  it.effect("builds both images for PLATFORM, checks them, saves one archive and tags it by date and commit", () => Effect.gen(function* () {
    // The test clock starts at the epoch, so the date part is fixed.
    const tag = "19700101-abc1234"
    const { exit, folder, calls } = yield* run("linux/arm64", "linux/arm64", "", imageArchive([`review-desk:${tag}`, `review-desk-backup:${tag}`], "linux/arm64"))
    expect(Exit.isSuccess(exit)).toBe(true)
    const nas = settings("linux/arm64")
    expect(calls).toEqual([
      "git rev-parse --short=7 HEAD",
      "git status --porcelain",
      `docker buildx build --platform linux/arm64 --build-arg BUN_IMAGE=${nas.BUN_IMAGE} -f ${source("dockerfile")} --load -t review-desk:${tag} ${repositoryRoot}`,
      `docker buildx build --platform linux/arm64 --build-arg RESTIC_BASE_IMAGE=${nas.RESTIC_BASE_IMAGE} -f ${source("backupDockerfile")} --load -t review-desk-backup:${tag} ${source("backupDockerfile").replace(/\/Dockerfile$/, "")}`,
      `docker image inspect --platform linux/arm64 --format {{.Os}}/{{.Architecture}} review-desk:${tag}`,
      `docker image inspect --platform linux/arm64 --format {{.Os}}/{{.Architecture}} review-desk-backup:${tag}`,
      `docker save --platform linux/arm64 -o ${join(folder, config.output.images)} review-desk:${tag} review-desk-backup:${tag}`,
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
})
