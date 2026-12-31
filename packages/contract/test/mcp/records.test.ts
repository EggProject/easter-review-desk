import { expect, it } from "@effect/vitest"
import { Effect, Schema, Struct } from "effect"
import { Review, TextReview } from "@easter-review-desk/domain-schemas/review"
import { DecisionRow } from "@easter-review-desk/mcp-contract/decision-row"
import { InputMark } from "@easter-review-desk/mcp-contract/markers"
import { FirstSide, SingleSide } from "@easter-review-desk/mcp-contract/send-media"
import { tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import { LocalMediaPath } from "@easter-review-desk/mcp-contract/wire-values"
import { alter, roundTrip } from "./payload.ts"
import records from "./records.json" with { type: "json" }
import fixtures from "./tools.json" with { type: "json" }

function find<T extends { name: string }>(fixtures: ReadonlyArray<T>, name: string): T {
  const fixture = fixtures.find((fixture) => fixture.name === name)
  if (fixture === undefined) throw new Error(`Missing golden ${name}`)
  return fixture
}

it.effect("matches the recorded file transfers and missing archive member error", () => Effect.sync(() => {
  const { media } = records
  const sends = fixtures.cases.review_send
  const local = roundTrip(tools.review_send.input, find(sends, "one local image of 5000000 bytes").request, "local image")
  const singleZip = roundTrip(tools.review_send.input, find(sends, "one ZIP image of 5000001 bytes").request, "single ZIP")
  const pairZip = find(sends, "ZIP with multi-file media only")
  expect(local).toHaveProperty("upload", roundTrip(LocalMediaPath, media.local.path, "recorded local path"))
  expect(media.local.bytes).toBe(5000000)
  expect(singleZip).toStrictEqual({
    title: "Kategória menü mobilon",
    question: "Elfogadod ezt az elrendezést?",
    kind: "single",
    upload: "/tmp/menu.zip",
    sides: [{ id: "a", label: "Mostani állapot", shots: [{ src: "menu/390.png", width: 390, commit: "commit-menu" }] }],
  })
  if (singleZip.kind !== "single" || singleZip.sides === undefined) throw new Error("Missing single ZIP side")
  expect(singleZip.upload).toBe(roundTrip(Schema.String, media.singleZip.path, "recorded single ZIP path"))
  expect(media.singleZip.entries.map(({ bytes }) => bytes)).toStrictEqual([5000001])
  expect(singleZip.sides[0].shots).toStrictEqual(roundTrip(SingleSide.fields.shots, media.singleZip.entries.map(({ path, width }) =>
    ({ src: path, width, commit: "commit-menu" })), "recorded single ZIP shot"))
  const pair = roundTrip(tools.review_send.input, pairZip.request, "pair ZIP")
  if (pair.kind !== "before-after" || !("sides" in pair)) throw new Error("Missing image pair")
  expect(pair.upload).toBe(roundTrip(Schema.String, media.pairZip.path, "recorded pair ZIP path"))
  const hashes = Schema.Tuple([Schema.NonEmptyString, Schema.NonEmptyString])
  roundTrip(hashes, media.pairZip.entries.map(({ hash }) => hash), "recorded pair ZIP hashes")
  expect(pair.sides.flatMap((side) => side.shots)).toStrictEqual(roundTrip(
    FirstSide.fields.shots,
    media.pairZip.entries.map(({ path, width }, index) => ({ src: path, width, commit: index === 0 ? "commit-old" : "commit-new" })),
    "recorded pair ZIP shots",
  ))
  const missing = alter(pairZip.request, ["sides", 0, "shots", 0, "src"], media.missingMedia.path)
  roundTrip(tools.review_send.input, missing, "missing ZIP entry request")
  const error = fixtures.errors.find((fixture) => fixture.reason === "missing ZIP member")
  if (error === undefined) throw new Error("Missing archive error fixture")
  expect(roundTrip(tools.review_send.error, error.response, "missing ZIP entry").content[0].text)
    .toBe(`${media.missingMedia.path}: ${media.missingMedia.reason}`)
}))

it.effect("matches the recorded nonfatal width warning", () => Effect.sync(() => {
  const { request, response } = find(fixtures.cases.review_send, "nonfatal width mismatch")
  const send = roundTrip(tools.review_send.input, request, "width mismatch")
  if (send.kind !== "spec-vs-result") throw new Error("Missing width mismatch image pair")
  expect(send.sides[0].shots[0]?.width).toBe(records.media.widthMismatch.declared)
  expect(roundTrip(tools.review_send.result, response, "width warning").structuredContent).toMatchObject({
    id: "review-spec", warnings: [records.media.widthMismatch.warning],
  })
}))

it.effect("pins the original round for marks and comments", () => Effect.sync(() => {
  for (const [name, mark] of [
    ["mark only", records.annotate.sideMark],
    ["text mark", records.annotate.textMark],
    ["video mark", records.annotate.videoMark],
    ["second HTML option only", records.annotate.htmlMark],
  ] as const) {
    const { request } = find(fixtures.cases.review_annotate, name)
    const decoded = roundTrip(tools.review_annotate.input, request, name)
    expect(decoded.markers).toStrictEqual([roundTrip(InputMark, mark, name)])
  }
  const { request } = find(fixtures.cases.review_annotate, "comment only")
  const annotation = roundTrip(tools.review_annotate.input, request, "comment")
  expect(annotation.comment).toBe(roundTrip(Schema.String, records.annotate.comment, "recorded comment"))
  const original = roundTrip(Review, records.intake.first, "original round")
  expect(annotation.review_id).toBe(original.id)
  expect(original.rounds.map(({ n }) => n)).toStrictEqual([roundTrip(Schema.Int, records.annotate.round, "annotated round")])
}))

const withdrawalRecord = Schema.Struct({
  ...Struct.pick(TextReview.fields, ["id", "status", "rounds"]),
  decisions: Schema.Array(DecisionRow),
})

it.effect("preserves the recorded review ID, rounds and decisions on withdrawal", () => Effect.sync(() => {
  const before = roundTrip(withdrawalRecord, records.withdrawal.before, "before withdrawal")
  const after = roundTrip(withdrawalRecord, records.withdrawal.after, "after withdrawal")
  const withdrawal = find(fixtures.cases.review_withdraw, "reason recorded")
  expect(roundTrip(tools.review_withdraw.input, withdrawal.request, "withdrawal request").review_id).toBe(before.id)
  expect(after.id).toBe(before.id)
  expect(before.status).toBe("waiting-user")
  expect(after.status).toBe("superseded")
  expect(after.rounds).toStrictEqual(before.rounds)
  expect(after.decisions).toStrictEqual(before.decisions)
}))

it.effect("pins the metadata-only text hit and the exact matches for each period boundary", () => Effect.sync(() => {
  const searches = fixtures.cases.decisions_search
  const match = find(searches, "page metadata text match")
  const filter = roundTrip(tools.decisions_search.input, match.request, "page text")
  const submitted = roundTrip(tools.review_send.input, records.searches.match, "submitted page")
  const rows = records.searches.records.map(({ decision, ...metadata }) => ({
    ...metadata, decision: roundTrip(DecisionRow, decision, "recorded decision"),
  }))
  expect(filter.text).toBe(submitted.page)
  const matches = rows.filter((row) => row.page === filter.text)
  expect(matches.map((row) => row.decision.id)).toStrictEqual(["decision-match"])
  expect(matches.map((row) => row.decision)).toStrictEqual(
    roundTrip(tools.decisions_search.result, match.response, "page text result").structuredContent.decisions,
  )
  expect(JSON.stringify(rows.map(({ decision }) => decision))).not.toContain(filter.text)
  expect(submitted.title).not.toContain(filter.text)
  for (const name of ["from only", "to only", "both time bounds", "filters together"]) {
    const { request, response } = find(searches, name)
    const { period, issue, outcome, text } = roundTrip(tools.decisions_search.input, request, name)
    if (period === undefined) throw new Error(`Missing period in ${name}`)
    const expected = rows.filter(({ page, issue: rowIssue, decision: { at, outcome: rowOutcome } }) =>
      (text === undefined || page === text) && (issue === undefined || rowIssue === issue) &&
      (outcome === undefined || rowOutcome === outcome) &&
      (period.from === undefined || Date.parse(at) >= Date.parse(period.from)) &&
      (period.to === undefined || Date.parse(at) <= Date.parse(period.to)),
    )
    expect(roundTrip(tools.decisions_search.result, response, name).structuredContent.decisions)
      .toStrictEqual(expected.map(({ decision }) => decision))
  }
}))

it.effect("pins the complete unfiltered list, individual filters, overlap and reassignment", () => Effect.sync(() => {
  const list = fixtures.cases.submissions_list
  const rows = tools.submissions_list.result.fields.structuredContent.fields.submissions
  const unassigned = roundTrip(rows, records.assignments.unassigned, "unassigned records")
  const assigned = roundTrip(rows, records.assignments.assigned, "assigned records")
  const all = [...assigned, ...roundTrip(rows, [records.assignments.stillUnassigned], "still unassigned")]
  for (const [name, ids] of [
    ["unfiltered list", ["sub-a", "sub-b", "sub-c", "sub-d"]],
    ["session filter", ["sub-a", "sub-b"]],
    ["issue filter", ["sub-a", "sub-c"]],
    ["both filters", ["sub-a"]],
    ["no matching combination", []],
  ] as const) {
    const { request, response } = find(list, name)
    const filters = roundTrip(tools.submissions_list.input, request, name)
    const filtered = all.filter((row) =>
      (filters.session_id === undefined || row.sessionId === filters.session_id) &&
      (filters.issue === undefined || row.issueKey === filters.issue),
    )
    expect(roundTrip(tools.submissions_list.result, response, name).structuredContent.submissions).toStrictEqual(filtered)
    expect(filtered.map(({ id }) => id)).toStrictEqual(ids)
  }
  const [reassigned, withoutTargetAfter] = roundTrip(rows, [
    records.assignments.reassignedAfter, records.assignments.withoutTargetAfter,
  ], "records after reassignment and missing target")
  for (const { name, request } of fixtures.cases.submission_assign) {
    const target = roundTrip(tools.submission_assign.input, request, "assignment")
    const saved = name === "reassignment replaces both targets"
      ? reassigned
      : assigned.find(({ id }) => id === target.submission_id)
    expect(saved).toBeDefined()
    expect([saved?.sessionId, saved?.issueKey]).toStrictEqual([target.session_id, target.issue])
  }
  expect(reassigned).toStrictEqual({ ...unassigned[0], issueKey: "Kosár árfeliratának javítása" })
  expect(withoutTargetAfter).toStrictEqual(unassigned[0])
}))
