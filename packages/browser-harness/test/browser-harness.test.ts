import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { join } from "node:path"
import { writeFile } from "node:fs/promises"
import { startService } from "../src/browser-harness.ts"
import { tempFolder } from "../src/effect/temp-folder.ts"

it.live("reads the first line and stops the running service twice", () => Effect.gen(function* () {
  const entry = join(yield* tempFolder, "ready.ts")
  yield* Effect.promise(() => writeFile(entry, [
    'console.log(JSON.stringify({ value: process.argv[2] }))',
    'console.log("diagnostics")',
    'setInterval(() => {}, 60000)',
  ].join("\n")))
  const service = yield* Effect.acquireRelease(
    Effect.promise(() => startService(entry, ["árvíz"])),
    running => Effect.promise(() => running.stop()),
  )
  expect(service.line).toEqual({ value: "árvíz" })
  yield* Effect.promise(() => service.stop())
}))

it.live.each([
  { source: "console.log('unreadable')", failure: SyntaxError },
  { source: "process.exit(3)", failure: /before its first line.*code 3/ },
])("rejects an invalid startup with $source", ({ source, failure }) => Effect.gen(function* () {
  const entry = join(yield* tempFolder, "bad-start.ts")
  yield* Effect.promise(() => writeFile(entry, source))
  yield* Effect.promise(async () => { await expect(startService(entry)).rejects.toThrow(failure) })
}))
