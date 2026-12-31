import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { join } from "node:path"
import { readFile, writeFile } from "node:fs/promises"
import { startService } from "../src/browser-harness.ts"
import { tempFolder } from "../src/effect/temp-folder.ts"

const waitForTermination = [
  'import { MessageChannel } from "node:worker_threads"',
  'new MessageChannel().port1.ref()',
].join("\n")

it.live("reads the first line and stops the running service twice", () => Effect.gen(function* () {
  const entry = join(yield* tempFolder, "ready.ts")
  yield* Effect.promise(() => writeFile(entry, [
    'console.log(JSON.stringify({ value: process.argv[2] }))',
    'console.log("diagnostics")',
    waitForTermination,
  ].join("\n")))
  const service = yield* Effect.acquireRelease(
    Effect.promise(() => startService(entry, ["árvíz"])),
    running => Effect.promise(() => running.stop()),
  )
  expect(service.line).toEqual({ value: "árvíz" })
  yield* Effect.promise(() => service.stop())
}))

it.live.each([0, 3])("rejects a service that exits with code %i before its first line", code => Effect.gen(function* () {
  const entry = join(yield* tempFolder, "no-output.ts")
  yield* Effect.promise(() => writeFile(entry, "process.exit(" + String(code) + ")"))
  yield* Effect.promise(async () => {
    await expect(startService(entry)).rejects.toThrow("ended before its first line (code " + String(code))
  })
}))

it.live("waits for the child to stop before rejecting an invalid first line", () => Effect.gen(function* () {
  const folder = yield* tempFolder
  const entry = join(folder, "malformed.ts")
  const processFile = join(folder, "child.pid")
  yield* Effect.promise(() => writeFile(entry, [
    'import { writeFileSync } from "node:fs"',
    'writeFileSync(process.argv[2], String(process.pid))',
    'console.log("not JSON")',
    waitForTermination,
  ].join("\n")))
  yield* Effect.promise(async () => { await expect(startService(entry, [processFile])).rejects.toThrow(SyntaxError) })
  const identifier = Number(yield* Effect.promise(() => readFile(processFile, "utf8")))
  expect(identifier).toBeGreaterThan(0)
  expect(() => process.kill(identifier, 0)).toThrow()
}))
