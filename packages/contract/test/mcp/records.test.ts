import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { tools } from "../../src/mcp/tools.ts"
import { alter, roundTrip } from "./payload.ts"
import records from "./records.json" with { type: "json" }
import fixtures from "./tools.json" with { type: "json" }

function find<T extends { name: string }>(fixtures: ReadonlyArray<T>, name: string): T {
  const fixture = fixtures.find((fixture) => fixture.name === name)
  if (fixture === undefined) throw new Error(`Missing golden ${name}`)
  return fixture
}

it.effect("matches the recorded file transfers, archive errors and exact width warning", () => Effect.sync(() => {
  const { media } = records
  const sends = fixtures.cases.review_send
  const local = find(sends, "one local image of 2000000 bytes").request
  const singleZip = find(sends, "one ZIP image of 2000001 bytes").request
  const pairZip = find(sends, "ZIP with multi-file media only")
  expect(local).toHaveProperty("upload", media.local.path)
  expect(media.local.bytes).toBe(2000000)
  expect(singleZip).toStrictEqual({
    title: "Kategória menü mobilon",
    question: "Elfogadod ezt az elrendezést?",
    kind: "single",
    upload: "/tmp/menu.zip",
    sides: [{ id: "a", label: "Mostani állapot", shots: [{ src: "menu/390.png", width: 390, commit: "commit-menu" }] }],
  })
  expect(media.singleZip.entries).toStrictEqual([{ path: "menu/390.png", bytes: 2000001, width: 390 }])
  const pair = roundTrip(tools.review_send.input, pairZip.request, "pair ZIP")
  if (pair.kind !== "before-after" || !("sides" in pair)) throw new Error("Missing image pair")
  expect(pair.upload).toBe(media.pairZip.path)
  expect(pair.sides.flatMap((side) => side.shots.map(({ src, width, commit }) => [src, width, commit]))).toStrictEqual(
    media.pairZip.entries.map(({ path, width }, index) => [path, width, index === 0 ? "commit-old" : "commit-new"]),
  )
  expect(media.pairZip.entries.map(({ hash }) => hash)).toHaveLength(2)
  const missing = alter(pairZip.request, ["sides", 0, "shots", 0, "src"], media.missingMedia.path)
  roundTrip(tools.review_send.input, missing, "missing ZIP entry request")
  const error = fixtures.errors.find((fixture) => fixture.reason === "missing ZIP member")
  if (error === undefined) throw new Error("Missing archive error fixture")
  expect(roundTrip(tools.review_send.error, error.response, "missing ZIP entry").content[0].text)
    .toBe(`${media.missingMedia.path}: ${media.missingMedia.reason}`)
  expect(media.missingMedia.reviewsAfter).toStrictEqual(media.missingMedia.reviewsBefore)
  const width = find(sends, "nonfatal width mismatch").response
  expect(roundTrip(tools.review_send.result, width, "width warning").structuredContent).toMatchObject({
    id: "review-spec", warnings: ["320-nak jelölve, 400 képpontnak mérve"],
  })
}))

it.effect("pins the original round for marks and comments and retains withdrawn history", () => Effect.sync(() => {
  for (const [name, mark] of [
    ["mark only", records.annotate.sideMark],
    ["text mark", records.annotate.textMark],
    ["video mark", records.annotate.videoMark],
    ["second HTML option only", records.annotate.htmlMark],
  ] as const) {
    const { request } = find(fixtures.cases.review_annotate, name)
    const decoded = roundTrip(tools.review_annotate.input, request, name)
    expect(decoded.markers).toStrictEqual([mark])
  }
  const { request } = find(fixtures.cases.review_annotate, "comment only")
  expect(roundTrip(tools.review_annotate.input, request, "comment").comment).toBe(records.annotate.comment)
  expect(records.intake.first.rounds.map(({ n }) => n)).toStrictEqual([records.annotate.round])
  const { before, after } = records.withdrawal
  const withdrawal = find(fixtures.cases.review_withdraw, "reason recorded")
  expect(withdrawal.request.review_id).toBe(before.id)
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
  expect(filter.text).toBe(records.searches.match.page)
  const matches = records.searches.records.filter((row) => row.page === filter.text)
  expect(matches.map((row) => row.decision.id)).toStrictEqual(["decision-match"])
  expect(matches.map((row) => row.decision)).toStrictEqual(match.response.structuredContent.decisions)
  expect(JSON.stringify(records.searches.records.map(({ decision }) => decision))).not.toContain(filter.text)
  expect(records.searches.match.title).not.toContain(filter.text)
  for (const name of ["from only", "to only", "both time bounds", "filters together"]) {
    const { request, response } = find(searches, name)
    const { period } = roundTrip(tools.decisions_search.input, request, name)
    if (period === undefined) throw new Error(`Missing period in ${name}`)
    const expected = records.searches.records.filter(({ decision: { at } }) =>
      (period.from === undefined || Date.parse(at) >= Date.parse(period.from)) &&
      (period.to === undefined || Date.parse(at) <= Date.parse(period.to)),
    )
    expect(response.structuredContent.decisions).toStrictEqual(expected.map(({ decision }) => decision))
  }
}))

it.effect("pins the unassigned default, individual filters, overlap and saved targets", () => Effect.sync(() => {
  const list = fixtures.cases.submissions_list
  const { unassigned, assigned, alreadyAssignedAfter, withoutTargetAfter } = records.assignments
  expect(find(list, "unassigned default").response.structuredContent.submissions).toStrictEqual(unassigned)
  for (const [name, ids] of [
    ["unassigned default", ["sub-a", "sub-b", "sub-c"]],
    ["session filter", ["sub-a", "sub-b"]],
    ["issue filter", ["sub-a", "sub-c"]],
    ["both filters", ["sub-a"]],
    ["no matching combination", []],
  ] as const) {
    const { request, response } = find(list, name)
    const filters = roundTrip(tools.submissions_list.input, request, name)
    const state = name === "unassigned default" ? unassigned : assigned
    const filtered = state.filter((row) =>
      (filters.session_id === undefined || ("sessionId" in row && row.sessionId === filters.session_id)) &&
      (filters.issue === undefined || ("issueKey" in row && row.issueKey === filters.issue)),
    )
    expect(response.structuredContent.submissions).toStrictEqual(filtered)
    expect(filtered.map(({ id }) => id)).toStrictEqual(ids)
  }
  for (const { request } of fixtures.cases.submission_assign) {
    const target = roundTrip(tools.submission_assign.input, request, "assignment")
    const saved = assigned.find(({ id }) => id === target.submission_id)
    expect(saved).toBeDefined()
    expect([saved?.sessionId, saved?.issueKey]).toStrictEqual([target.session_id, target.issue])
  }
  expect(alreadyAssignedAfter).toStrictEqual(assigned[0])
  expect(withoutTargetAfter).toStrictEqual(unassigned[0])
}))
