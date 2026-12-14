import { expect, it } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"
import { DecisionDetail, DecisionParams } from "../../../src/http/queries/shapes.ts"

it.effect("round trips a decision and its first round, including an empty question and no media", () =>
  Effect.sync(() => {
    const sample = {
      decision: {
        id: "D-0001", reviewId: "review", reviewTitle: "Copy", issueKey: "SHOP-101",
        sessionId: "session", outcome: "accepted", optionLabel: "", note: "Keep it.",
        at: "2026-01-03T12:00:00.000Z",
      },
      round: { n: 1, question: "", kind: "text", options: [] },
    }
    const decoded = Schema.decodeUnknownSync(DecisionDetail)(sample)
    expect(Schema.encodeSync(DecisionDetail)(decoded)).toStrictEqual(sample)
    const before = { label: "Before", text: "" }
    const after = { label: "After", text: "Revised text." }
    for (const sides of [{ before }, { after }, { before, after }]) {
      const withText = { ...sample, round: { ...sample.round, ...sides } }
      expect(Schema.encodeSync(DecisionDetail)(Schema.decodeUnknownSync(DecisionDetail)(withText))).toStrictEqual(withText)
    }
    for (const sides of [{ before: { ...before, text: 0 } }, { after: { text: after.text } }]) {
      expect(Result.isFailure(Schema.decodeUnknownResult(DecisionDetail)({
        ...sample, round: { ...sample.round, ...sides },
      }))).toBe(true)
    }
    expect(Result.isFailure(Schema.decodeUnknownResult(DecisionDetail)({
      ...sample, round: { ...sample.round, n: 0 },
    }))).toBe(true)
    expect(Result.isFailure(Schema.decodeUnknownResult(DecisionDetail)({
      ...sample, round: { ...sample.round, question: 3 },
    }))).toBe(true)
  }))

it.effect("requires a nonempty decision ID", () => Effect.sync(() => {
  const decode = Schema.decodeUnknownResult(DecisionParams)
  expect(Result.isSuccess(decode({ decisionId: "D-0001" }))).toBe(true)
  expect(Result.isFailure(decode({ decisionId: "" }))).toBe(true)
}))
