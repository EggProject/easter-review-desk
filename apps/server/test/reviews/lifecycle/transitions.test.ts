import { readFile } from "node:fs/promises"
import type { DecisionRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { readLifecycle, readWaiting } from "@easter-review-desk/review-operations/review-operations"
import { choiceFacts, inFixtureStore, sampleFacts, seedRound, seedWithdrawal } from "./fixtures.ts"
import { webLifecycle } from "./http.ts"

const golden = (name: string, actual: unknown) => Effect.gen(function* () {
  const contents = yield* Effect.promise(() => readFile(new URL(`./goldens/${name}.json`, import.meta.url), "utf8"))
  const expected: unknown = JSON.parse(contents)
  assertGoldenJson(actual, expected)
})

const setClock = TestClock.setTime(Date.UTC(2026, 0, 3))

const decisions: ReadonlyArray<DecisionRequest & { reviewId: string; status: string; facts: typeof sampleFacts }> = [
  { reviewId: "review-accept", outcome: "accepted", optionId: "lower", note: "", status: "decided", facts: choiceFacts },
  { reviewId: "review-change", outcome: "accepted-with-changes", note: "  Move the button.\nKeep its label.  ", status: "waiting-agent", facts: sampleFacts },
  { reviewId: "review-reject", outcome: "rejected", note: "Neither layout fits.", status: "waiting-agent", facts: choiceFacts },
]

for (const { reviewId, outcome, optionId, note, status, facts } of decisions) {
  it.effect(`records ${outcome} as ${status} with the saved decision and round golden`, () =>
    inFixtureStore(Effect.gen(function* () {
      yield* setClock
      yield* seedRound(reviewId, 1, facts)
      expect(yield* readWaiting).toEqual([reviewId])
      const post = yield* webLifecycle
      const response = yield* post(reviewId, "decisions", { outcome, optionId, note })
      expect(response.status).toBe(200)
      const saved: unknown = yield* Effect.promise(() => response.json())
      yield* golden(reviewId, { saved, state: yield* readLifecycle(reviewId), waiting: yield* readWaiting })
    })))
}

it.effect("keeps a comment-only review waiting-user with zero decisions and verbatim text", () =>
  inFixtureStore(Effect.gen(function* () {
    yield* setClock
    const reviewId = "review-comment"
    yield* seedRound(reviewId)
    const post = yield* webLifecycle
    const response = yield* post(reviewId, "comments", { author: "user", text: "  Why did it move down?\nPlease clarify. " })
    expect(response.status).toBe(200)
    const saved: unknown = yield* Effect.promise(() => response.json())
    yield* golden(reviewId, { saved, state: yield* readLifecycle(reviewId), waiting: yield* readWaiting })
  })))

it.effect("withdraws a reopened item and preserves the exact prior rounds and decision", () =>
  inFixtureStore(Effect.gen(function* () {
    yield* setClock
    yield* seedWithdrawal
    const reviewId = "review-withdraw"
    const before = yield* readLifecycle(reviewId)
    expect(before.status).toBe("waiting-user")
    expect(yield* readWaiting).toEqual([reviewId])
    const post = yield* webLifecycle
    const response = yield* post(reviewId, "withdrawal", { reason: "  Replaced with the new design. " })
    expect(response.status).toBe(200)
    const saved: unknown = yield* Effect.promise(() => response.json())
    const state = yield* readLifecycle(reviewId)
    expect(state.rounds).toStrictEqual(before.rounds)
    expect(state.decisions).toStrictEqual(before.decisions)
    yield* golden(reviewId, { saved, state, waiting: yield* readWaiting })
  })))

it.effect("uses updated facts for a second decision and writes only the latest round", () =>
  inFixtureStore(Effect.gen(function* () {
    yield* setClock
    const reviewId = "review-revised"
    yield* seedRound(reviewId, 1, choiceFacts)
    const post = yield* webLifecycle
    const first = yield* post(reviewId, "decisions", {
      outcome: "accepted-with-changes", optionId: "lower", note: "Move it slightly.",
    })
    expect(first.status).toBe(200)
    const before = yield* readLifecycle(reviewId)
    expect(before.status).toBe("waiting-agent")
    yield* seedRound(reviewId, 2, {
      ...choiceFacts,
      title: "Revised button placement",
      options: [{ id: "lower", label: "Lower with more spacing" }],
    })
    expect(yield* readWaiting).toStrictEqual([reviewId])
    const second = yield* post(reviewId, "decisions", { outcome: "accepted", optionId: "lower", note: "Ready." })
    expect(second.status).toBe(200)
    const state = yield* readLifecycle(reviewId)
    expect(state.status).toBe("decided")
    expect(state.rounds).toStrictEqual([
      ...before.rounds,
      { n: 2, at: "2026-01-02T00:00:00.000Z", summary: "Revised submission", outcome: "accepted", note: "Ready." },
    ])
    expect(state.decisions.slice(0, 1)).toStrictEqual(before.decisions)
    expect(state.decisions[1]).toMatchObject({
      id: "D-0002", reviewTitle: "Revised button placement", optionLabel: "Lower with more spacing", note: "Ready.",
    })
  })))
