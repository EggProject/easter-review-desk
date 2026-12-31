import { expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { BatchSummary } from "@easter-review-desk/domain-schemas/batch-summary"
import { Decision, isNoOptionRejection, noOptionLabel } from "@easter-review-desk/domain-schemas/decision"
import { DecisionLabels, encodeDecisionLabels, EncodedDecisionLabels, fillDecisionLabels } from "@easter-review-desk/domain-schemas/decision-labels"
import { Round } from "@easter-review-desk/domain-schemas/review"

const sample: Decision = {
  id: "D-1", reviewId: "r", reviewTitle: "Test", issueKey: "1", sessionId: "s",
  at: "2026-01-03T12:00:00Z", outcome: "rejected", optionLabel: noOptionLabel, note: "Keep {{ok}}.",
}
const labels: DecisionLabels = {
  language: "en", noOption: "None", batch: { one: "{{ok}} OK, {{count}} change", other: "{{ok}} OK, {{count}} changes" },
  mark: "mark {{n}}",
}
const note = { page: "A, B: {{n}}", width: 1280, text: "One\ntwo {{count}}" }
const mark = { ...note, mark: 2 }

it("recognizes only an optionless rejection bearing the contract value", () => {
  expect(noOptionLabel).toBe("no-option")
  expect(isNoOptionRejection(sample)).toBe(true)
  expect(fillDecisionLabels(sample, labels)).toStrictEqual({ optionLabel: "None", note: sample.note })
  for (const decision of [
    { ...sample, outcome: "accepted" }, { ...sample, outcome: "accepted-with-changes" },
    { ...sample, optionId: "choice" }, { ...sample, optionId: "" },
    { ...sample, optionLabel: "Egyik sem" }, { ...sample, optionLabel: "" }, { ...sample, optionLabel: "other" },
  ] satisfies Decision[]) {
    expect(isNoOptionRejection(decision)).toBe(false)
    expect(fillDecisionLabels(decision, labels)).toStrictEqual({ optionLabel: decision.optionLabel, note: sample.note })
  }
})

it("accepts an optional ordered batch on decisions and rounds", () => {
  const round = { n: 1, at: sample.at, summary: "" }
  expect(Schema.decodeUnknownSync(Round)(round)).toStrictEqual(round)
  expect(Schema.decodeUnknownSync(Decision)(sample)).toStrictEqual(sample)
  for (const notes of [[], [note], [mark], [note, mark]]) {
    const batch = { ok: 0, change: 1, notes }
    expect(Schema.decodeUnknownSync(BatchSummary)(batch)).toStrictEqual(batch)
    expect(Schema.decodeUnknownSync(Round)({ ...round, batch })).toStrictEqual({ ...round, batch })
    const decision = { ...sample, outcome: "accepted-with-changes", optionLabel: "", note: "", batch }
    expect(Schema.decodeUnknownSync(Decision)(decision)).toStrictEqual(decision)
  }
})

it("preserves the declared shot width in both kinds of batch note", () => {
  for (const width of [390.5, 0, -1]) {
    const batch = { ok: 0, change: 1, notes: [{ ...note, width }, { ...mark, width }] }
    expect(Schema.decodeUnknownSync(BatchSummary)(batch)).toStrictEqual(batch)
  }
})

it("rejects malformed counts and notes without treating an invalid mark as a frame note", () => {
  const valid = { ok: 2, change: 0, notes: [] }
  for (const invalid of [
    null, undefined, true, 1, "", [], {}, { ok: 1, change: 2 }, { change: 1, notes: [] }, { ok: 2, notes: [] },
    { ...valid, notes: "x" }, { ...valid, notes: [null] },
    ...[-1, 0.1, "1", false, undefined].flatMap(n => [{ ...valid, change: n }, { ...valid, ok: n }]),
    ...[0, -1, 1.5, "1", null, undefined].map(value => ({ ...valid, notes: [{ ...note, mark: value }] })),
    ...[{ page: 1 }, { text: false }, { width: null }, { width: "390" }].map(value => ({ ...valid, notes: [{ ...note, ...value }] })),
  ]) expect(Schema.is(BatchSummary)(invalid)).toBe(false)
})

it("validates the label wire format and interpolates only the supplied templates", () => {
  expect(Schema.decodeUnknownSync(EncodedDecisionLabels)(encodeDecisionLabels(labels))).toStrictEqual(labels)
  const decision: Decision = {
    ...sample, outcome: "accepted-with-changes", note: "", optionLabel: "", batch: { ok: 25, change: 1, notes: [note, mark] },
  }
  expect(fillDecisionLabels(decision, labels)).toStrictEqual({
    optionLabel: "25 OK, 1 change",
    note: "A, B: {{n}}, 1280: One\ntwo {{count}}\nA, B: {{n}}, 1280, mark 2: One\ntwo {{count}}",
  })
  expect(fillDecisionLabels(decision, { ...labels, batch: { other: labels.batch.other } }).optionLabel).toBe("25 OK, 1 changes")
  for (const value of [
    null, ...["", " ", "no {{ok}}"].map(noOption => ({ ...labels, noOption })),
    ...["", "{{n", "{{n}}{{n}}", "{{ok}}", "mark"].map(mark => ({ ...labels, mark })),
    ...["", "{{ok}}", "{{count}}", "{{ok}} {{count}} {{count}}", "{{ok}} {{count}} {{bad}}"].flatMap(other => [
      { ...labels, batch: { other } }, { ...labels, batch: { ...labels.batch, one: other } },
    ]),
  ]) expect(Schema.is(DecisionLabels)(value)).toBe(false)
})
