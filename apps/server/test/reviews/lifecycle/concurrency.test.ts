import { config } from "../../../src/settings.ts"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readLifecycle } from "@easter-review-desk/review-operations/review-operations"
import { inFixtureStore, seedRound } from "./fixtures.ts"
import { webLifecycle } from "./http.ts"

it.effect("saves exactly one decision ID and its verbatim note for concurrent calls on the same round", () =>
  inFixtureStore(Effect.gen(function* () {
    const reviewId = "review-parallel"
    yield* seedRound(reviewId)
    const post = yield* webLifecycle
    const firstNote = "  Move the button down.\nKeep the spacing. "
    const secondNote = " Keep the text.\nMove the icon.  "
    const [first, second] = yield* Effect.all([
      post(reviewId, "decisions", { outcome: "accepted-with-changes", note: firstNote }),
      post(reviewId, "decisions", { outcome: "accepted-with-changes", note: secondNote }),
    ], { concurrency: config.tests.pairConcurrency })
    expect([first.status, second.status].sort()).toEqual([200, 409])
    const [winner, loser, note] = first.ok ? [first, second, firstNote] : [second, first, secondNote]
    const saved: unknown = yield* Effect.promise(() => winner.json())
    const error: unknown = yield* Effect.promise(() => loser.json())
    expect(error).toStrictEqual({ _tag: "Refused", reason: "status" })
    const state = yield* readLifecycle(reviewId)
    expect(state.decisions.map((decision) => decision.id)).toStrictEqual(["D-0001"])
    expect(state.decisions).toStrictEqual([saved])
    expect(state.decisions[0]?.note).toBe(note)
    expect(state.rounds[0]).toMatchObject({ n: 1, outcome: "accepted-with-changes", note })
  })))
