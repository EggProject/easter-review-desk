import { access, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

it.effect("removes a populated folder when its scoped program fails", () =>
  Effect.gen(function* () {
    let path = ""
    const result = yield* Effect.exit(Effect.scoped(Effect.gen(function* () {
      path = yield* tempFolder
      yield* Effect.promise(() => writeFile(join(path, "sample"), "data"))
      return yield* Effect.fail("expected failure")
    })))
    expect(result).toStrictEqual(Exit.fail("expected failure"))
    expect(path).not.toBe("")
    yield* Effect.promise(() => expect(access(path)).rejects.toMatchObject({ code: "ENOENT" }))
  }))
