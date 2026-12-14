import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { readLifecycle } from "../../../src/reviews/lifecycle/read.ts"
import { prepare, seedRound, withStore } from "./fixtures.ts"

const decideInProcess = (folder: string, reviewId: string, note: string) => {
  const entry = fileURLToPath(new URL("./restart-entry.ts", import.meta.url))
  const result = spawnSync(process.execPath, [entry, folder, reviewId, note], { encoding: "utf8", timeout: 10_000 })
  expect(result.error).toBeUndefined()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout.trimEnd().split("\n")).toHaveLength(1)
  return Schema.decodeUnknownSync(Schema.fromJsonString(Decision))(result.stdout)
}

it.effect("allocates D-0001 then D-0002 across process exit and preserves the first saved decision", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      yield* prepare
      yield* seedRound("review-first")
      yield* seedRound("review-second")
    }))
    const note = "  Keep the original label.\nThis is the first decision. "
    const first = decideInProcess(folder, "review-first", note)
    expect(first.id).toBe("D-0001")
    expect(first.note).toBe(note)
    const second = decideInProcess(folder, "review-second", "Keep the new layout.")
    expect(second.id).toBe("D-0002")
    yield* withStore(folder, Effect.gen(function* () {
      expect((yield* readLifecycle("review-first")).decisions).toStrictEqual([first])
      expect((yield* readLifecycle("review-second")).decisions).toStrictEqual([second])
    }))
  })))
