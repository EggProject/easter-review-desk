import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { readLifecycle } from "@easter-review-desk/review-operations/review-operations"
import { withStore } from "./fixtures.ts"

const decideInProcess = (folder: string, reviewId: string, note: string, initialReviews: readonly string[] = []) => {
  const entry = fileURLToPath(new URL("./restart-entry.ts", import.meta.url))
  const result = spawnSync(process.execPath, [entry, folder, reviewId, note, ...initialReviews], { encoding: "utf8" })
  expect(result.error).toBeUndefined()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout.trimEnd().split("\n")).toHaveLength(1)
  return Schema.decodeUnknownSync(Schema.fromJsonString(Decision))(result.stdout)
}

it.live("allocates D-0001 then D-0002 across process exit and preserves the first saved decision", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const firstReview = "review-first"
    const secondReview = "review-second"
    const note = "  Keep the original label.\nThis is the first decision. "
    const first = decideInProcess(folder, firstReview, note, [firstReview, secondReview])
    expect(first.id).toBe("D-0001")
    expect(first.note).toBe(note)
    const second = decideInProcess(folder, secondReview, "Keep the new layout.")
    expect(second.id).toBe("D-0002")
    yield* withStore(folder, Effect.gen(function* () {
      expect((yield* readLifecycle(firstReview)).decisions).toStrictEqual([first])
      expect((yield* readLifecycle(secondReview)).decisions).toStrictEqual([second])
    }))
  })))
