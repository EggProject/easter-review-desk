import { chmodSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Layer } from "effect"
import { errorText } from "../../src/cli/exit.ts"
import { parseEnvFile } from "../../src/config/env-file.ts"
import { ensureSecrets } from "../../src/package/secrets.ts"
import { config } from "../../src/settings.ts"
import { terminal } from "../support/terminal.ts"

const folder = () => mkdtempSync(join(tmpdir(), "nas-secrets-"))
const run = (directory: string) => {
  const io = terminal([])
  return { io, effect: Effect.exit(ensureSecrets(directory).pipe(Effect.provide(Layer.mergeAll(io.layer)))) }
}
const message = <A, E>(exit: Exit.Exit<A, E>) => {
  if (Exit.isSuccess(exit)) throw new Error("expected a failure")
  const reason = exit.cause.reasons.find((entry) => entry._tag === "Fail")
  return reason?._tag === "Fail" ? errorText(reason.error) : ""
}
const localPassword = parseEnvFile(readFileSync(new URL("../../docker/local.restic.env", import.meta.url), "utf8")).values.get("RESTIC_PASSWORD") ?? ""

describe("secret env files", () => {
  it.effect("creates the restic password once with mode 600, asks for the auth key, and keeps both afterwards", () => Effect.gen(function* () {
    const directory = folder()
    const restic = join(directory, config.output.resticEnv)
    const tailscale = join(directory, config.output.tailscaleEnv)
    const first = run(directory)
    expect(message(yield* first.effect)).toBe(`${tailscale}: a TS_AUTHKEY= után írd be a Tailscale auth key-t (tskey-…)`)
    for (const file of [restic, tailscale]) expect(statSync(file).mode & 0o777).toBe(config.output.secretMode)
    const password = readFileSync(restic, "utf8")
    expect(password).toMatch(new RegExp(`^RESTIC_PASSWORD=[a-f0-9]{${String(config.output.passwordBytes * 2)}}\\n$`))
    expect(first.io.lines.join("\n")).not.toContain(password.slice("RESTIC_PASSWORD=".length).trim())
    writeFileSync(tailscale, "TS_AUTHKEY=tskey-auth-test\n")
    const second = run(directory)
    expect(Exit.isSuccess(yield* second.effect)).toBe(true)
    expect(readFileSync(restic, "utf8")).toBe(password)
    expect(second.io.lines).toEqual([])
  }))

  it.effect("rejects a secret file whose mode is not 600", () => Effect.gen(function* () {
    const directory = folder()
    yield* run(directory).effect
    chmodSync(join(directory, config.output.resticEnv), 0o644)
    expect(message(yield* run(directory).effect)).toBe(`${join(directory, config.output.resticEnv)}: a fájl módja 644, 600 kell (chmod 600)`)
  }))

  it.effect("refuses a link to another installation's password", () => Effect.gen(function* () {
    const original = folder()
    const other = folder()
    yield* run(original).effect
    symlinkSync(join(original, config.output.resticEnv), join(other, config.output.resticEnv))
    expect(message(yield* run(other).effect)).toContain("közönséges fájl")
  }))

  it.effect("rejects the local development restic password", () => Effect.gen(function* () {
    const directory = folder()
    writeFileSync(join(directory, config.output.resticEnv), `RESTIC_PASSWORD=${localPassword}\n`, { mode: config.output.secretMode })
    expect(message(yield* run(directory).effect)).toBe(
      `${join(directory, config.output.resticEnv)}: a RESTIC_PASSWORD a helyi fejlesztői jelszó, a NAS-ra nem kerülhet`)
  }))
})
