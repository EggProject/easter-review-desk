import { BunServices } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { seed } from "../../src/runtime/seed.ts"
import { expectFailedStartup } from "../storage/migration-fixtures.ts"

it.effect.each([12, 13, 14, 15, 16])("stops administrator creation before authentication or password entry when migration %i fails",
  version => expectFailedStartup(version, settings => seed(settings, "admin@example.invalid").pipe(Effect.provide(BunServices.layer))))

it.live("rejects a piped password without echoing it to either output", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const password = randomUUID()
    const entry = fileURLToPath(new URL("../../src/runtime/seed.ts", import.meta.url))
    const result = Bun.spawnSync([process.execPath, entry, "admin@example.invalid", "--data-dir", folder], {
      stdin: Buffer.from(password + "\n"), stdout: "pipe", stderr: "pipe",
    })
    expect(result.exitCode).not.toBe(0)
    expect(result.stderr.toString()).toContain("interaktív terminál")
    expect(result.stderr.toString() + result.stdout.toString()).not.toContain(password)
  })))
