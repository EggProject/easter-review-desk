import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

it.effect("extension fixtures require an explicit successful prebuild", () => Effect.gen(function* () {
  const root = yield* tempFolder
  const product = join(root, "apps/extension")
  const output = join(root, "dist/browser")
  const status = join(output, "extension.status")
  yield* Effect.promise(() => mkdir(output, { recursive: true }))
  expect(() => prebuiltExtension(product)).toThrow("extension.status")
  for (const invalid of ["", "1", "unknown"]) {
    yield* Effect.promise(() => writeFile(status, invalid))
    expect(() => prebuiltExtension(product)).toThrow(JSON.stringify(invalid))
  }
  yield* Effect.promise(() => writeFile(status, "0"))
  expect(prebuiltExtension(product).status).toBe(0)
}))
