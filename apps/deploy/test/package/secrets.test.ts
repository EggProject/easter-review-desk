import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { imageBuild } from "@easter-review-desk/image-build/image-build"
import { config } from "../../src/operations.ts"

const folder = () => mkdtempSync(join(tmpdir(), "nas-secrets-"))
const hex = new RegExp(`^[a-f0-9]{${String(config.output.passwordBytes * 2)}}$`)
const all = [config.output.authEnv, config.output.resticEnv, config.output.tailscaleEnv, config.output.postgresPassword]

describe("the generated secrets", () => {
  it.effect("creates every secret the NAS lacks, with mode 600, and returns the restic password once", () => Effect.gen(function* () {
    const directory = folder()
    const created = yield* imageBuild.createMissingSecrets(config, directory, [])
    expect(created.files).toEqual(all.map((name) => join(directory, name)))
    for (const file of created.files) expect(statSync(file).mode & 0o777).toBe(config.output.secretMode)
    expect(readFileSync(join(directory, config.output.authEnv), "utf8")).toMatch(/^BETTER_AUTH_SECRET=[a-f0-9]+\n$/)
    expect(readFileSync(join(directory, config.output.tailscaleEnv), "utf8")).toBe("TS_AUTHKEY=\nTS_AUTHKEY2=\n")
    const restic = readFileSync(join(directory, config.output.resticEnv), "utf8")
    expect(restic).toBe(`RESTIC_PASSWORD=${Option.getOrThrow(created.resticPassword)}\n`)
    expect(Option.getOrThrow(created.resticPassword)).toMatch(hex)
    expect(readFileSync(join(directory, config.output.postgresPassword), "utf8")).toMatch(hex)
  }))

  it.effect("creates nothing the NAS already holds, and generates only missing files", () => Effect.gen(function* () {
    const directory = folder()
    expect(yield* imageBuild.createMissingSecrets(config, directory, all)).toEqual({ files: [], resticPassword: Option.none() })
    const partial = yield* imageBuild.createMissingSecrets(config, directory, [config.output.resticEnv, config.output.postgresPassword])
    expect(partial.files).toEqual([join(directory, config.output.authEnv), join(directory, config.output.tailscaleEnv)])
    expect(Option.isNone(partial.resticPassword)).toBe(true)
  }))

  it.effect("two runs generate different secrets", () => Effect.gen(function* () {
    const one = yield* imageBuild.createMissingSecrets(config, folder(), [])
    const two = yield* imageBuild.createMissingSecrets(config, folder(), [])
    expect(Option.getOrThrow(one.resticPassword)).not.toBe(Option.getOrThrow(two.resticPassword))
  }))

  it.effect("never writes over a file that is already in the work folder", () => Effect.gen(function* () {
    const directory = folder()
    writeFileSync(join(directory, config.output.resticEnv), "RESTIC_PASSWORD=earlier\n")
    const exit = yield* Effect.exit(imageBuild.createMissingSecrets(config, directory, []))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(readFileSync(join(directory, config.output.resticEnv), "utf8")).toBe("RESTIC_PASSWORD=earlier\n")
  }))
})
