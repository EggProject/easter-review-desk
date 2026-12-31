import { expect, it } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"
import { DecisionDetail, DecisionParams } from "@easter-review-desk/http-contract/queries/shapes"

it.effect("round trips a decision and its first round, including an empty question and no media", () =>
  Effect.sync(() => {
    const sample = {
      decision: {
        id: "D-0001", reviewId: "review", reviewTitle: "Copy", issueKey: "SHOP-101",
        sessionId: "session", outcome: "accepted", optionLabel: "", note: "Keep it.",
        at: "2026-01-03T12:00:00.000Z",
      },
      round: { n: 1, question: "", kind: "text", options: [], markers: [] },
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
    const marker = {
      id: "mark", n: 1, author: "user", frameId: "frame",
      x: 0, y: 0, w: 1, h: 1, note: "Keep this crop.",
      picture: { src: "/api/media/crop", width: 390, height: 24, x: 0, y: 0, w: 1, h: 1 },
    }
    const frame = {
      id: "frame", page: "Review page", verdict: "change", note: "Move the label.",
      shot: { id: "frame", src: "/api/media/frame", width: 390, measuredWidth: 390, height: 24,
        capturedAt: sample.decision.at, commit: "original" },
    }
    const batch = { ...sample.round, kind: "batch", markers: [marker], frames: [frame] }
    const withBatch = { ...sample, round: batch }
    expect(Schema.encodeSync(DecisionDetail)(Schema.decodeUnknownSync(DecisionDetail)(withBatch))).toStrictEqual(withBatch)
    for (const round of [
      { n: batch.n, question: batch.question, kind: batch.kind, options: batch.options, frames: batch.frames },
      { ...batch, markers: null },
      { ...batch, markers: [{ ...marker, picture: { ...marker.picture, src: 3 } }] },
      { ...batch, markers: [{ ...marker, x: -0.01 }] },
      { ...batch, frames: [{ ...frame, verdict: "unknown" }] },
      { ...batch, frames: [{ ...frame, note: 3 }] },
    ]) {
      expect(Result.isFailure(Schema.decodeUnknownResult(DecisionDetail)({ ...sample, round }))).toBe(true)
    }
  }))

it.effect("requires a nonempty decision ID", () => Effect.sync(() => {
  const decode = Schema.decodeUnknownResult(DecisionParams)
  expect(Result.isSuccess(decode({ decisionId: "D-0001" }))).toBe(true)
  expect(Result.isFailure(decode({ decisionId: "" }))).toBe(true)
}))
