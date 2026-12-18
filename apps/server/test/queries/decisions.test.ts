import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { DeskSnapshot } from "@easter-review-desk-mcp/contract/http/events/events"
import { DecisionResults } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import type { DecisionRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { accentControl, accentDecision, accentQueries } from "../../../../packages/test-kit/fixtures/decision-accent-search.ts"
import { decodeDecision, send } from "../reviews/batch/requests.ts"
import { inBatchStore, openBatchStore } from "../reviews/batch/store.ts"
import { openQueryHttp, type QueryRequest } from "./http.ts"
import { at, earlier, matchedDecision, matchingQuery, matchPage, otherDecisions, textItem } from "./sample.ts"
import { readJson, seedDecision, seedDesk, uploadReview } from "./seed.ts"

const search = Effect.fnUntraced(function* (request: QueryRequest, filters: Record<string, string>) {
  const query = new URLSearchParams(filters)
  const response = yield* request(`/api/decisions?${query.toString()}`)
  expect(response.status, query.toString()).toBe(200)
  return Schema.decodeUnknownSync(DecisionResults)(yield* readJson(response)).decisions
})

it.effect("intersects text, issue, outcome and inclusive date bounds across sessions, returning complete rows or an empty list", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    expect(yield* search(request, matchingQuery), "other session decision-match at both bounds").toStrictEqual([{
      id: "decision-match", outcome: "accepted", optionLabel: "Kiemelés", note: "Mehet.",
      reviewTitle: "Kártya elrendezése", at,
    }])
    const cases = [
      { key: "text", value: "nonmatching text" },
      { key: "issue", value: "SHOP-MISSING" },
      { key: "outcome", value: "rejected" },
      { key: "from", value: "2026-01-03T12:00:00.001Z" },
      { key: "to", value: "2026-01-03T11:59:59.999Z" },
    ]
    for (const { key, value } of cases) {
      expect(yield* search(request, { ...matchingQuery, [key]: value }), `${key} = ${value}`).toStrictEqual([])
    }
    const offset = yield* search(request, { ...matchingQuery, from: "2026-01-03T13:00:00+01:00" })
    expect(offset.map(({ id }) => id), "offset at the inclusive lower bound").toStrictEqual(["decision-match"])
    const rejected = yield* search(request, { ...matchingQuery, outcome: "rejected", from: earlier })
    expect(rejected.map(({ id }) => id), "earlier decision when both filters allow it").toStrictEqual(["decision-earlier"])
  })))

it.effect("finds decision-match by its original submitted page alone, including after a later round changes the page", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    yield* uploadReview(request, matchedDecision.reviewId, {
      ...textItem, page: "New page", sessionId: matchedDecision.sessionId,
    })
    const decisions = yield* search(request, { text: matchPage })
    expect(decisions.map(({ id }) => id), `submitted page ${matchPage}`).toStrictEqual(["decision-match"])
    const all = yield* search(request, {})
    expect(all).toHaveLength(3)
    for (const { id, reviewTitle, optionLabel, note } of all) {
      expect([reviewTitle, optionLabel, note].join(" "), id).not.toContain(matchPage)
    }
  })))

it.effect("returns only D-PRICE for each accent-free ar and AR query with the shared Ár fixture and control", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    for (const fixture of [accentDecision, accentControl]) {
      yield* seedDecision(request, fixture)
    }
    for (const text of accentQueries) {
      const results = yield* search(request, { text })
      expect(results.map(({ id }) => id), `search text ${text}`).toStrictEqual(["D-PRICE"])
    }
  })))

it.effect("rejects malformed date and outcome filters through the HTTP schema", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    for (const filter of ["from=2026-02-31T12:00:00Z", "to=yesterday", "outcome=approved"]) {
      const response = yield* request(`/api/decisions?${filter}`)
      expect(response.status, filter).toBe(400)
    }
  })))

const noOption = "Egyik sem"

const StoredLabel = Schema.Array(Schema.Struct({
  outcome: Schema.String, optionId: Schema.NullOr(Schema.String), optionLabel: Schema.String,
}))

const readStoredLabel = Effect.fnUntraced(function* (decisionId: string) {
  const sql = yield* SqlClient.SqlClient
  return Schema.decodeUnknownSync(StoredLabel)(yield* sql`
    SELECT outcome, option_id AS optionId, option_label AS optionLabel FROM review_decision WHERE id = ${decisionId}
  `)
})

const decideThroughHttp = (request: QueryRequest, reviewId: string, payload: DecisionRequest) =>
  send(request, "POST", `${reviewId}/decisions`, payload).pipe(Effect.flatMap(decodeDecision))

it.effect("persists and searches Egyik sem only for an optionless rejection", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    const blankOption = { id: "blank", label: "", description: "Javaslat címke nélkül.", recommended: false }
    const cases = [
      { reviewId: "review-rejected", options: [], payload: { outcome: "rejected", note: "Új tervet kérek." }, label: noOption },
      {
        reviewId: "review-rejected-blank", options: [blankOption],
        payload: { outcome: "rejected", optionId: blankOption.id, note: "Ez sem jó." }, label: "",
      },
      { reviewId: "review-accepted", options: [], payload: { outcome: "accepted", note: "" }, label: "" },
      { reviewId: "review-changes", options: [], payload: { outcome: "accepted-with-changes", note: "Nagyobb betű kell." }, label: "" },
      { reviewId: "review-explicit", options: [], payload: { outcome: "rejected", note: "Saját címkét kap." }, label: noOption },
    ] satisfies ReadonlyArray<{ reviewId: string; options: ReadonlyArray<typeof blankOption>; payload: DecisionRequest; label: string }>
    const saved: Decision[] = []
    for (const { reviewId, options, payload, label } of cases) {
      yield* uploadReview(request, reviewId, { ...textItem, options })
      const decision = yield* decideThroughHttp(request, reviewId, payload)
      expect(decision, reviewId).toStrictEqual({
        id: decision.id, reviewId, reviewTitle: textItem.title, issueKey: textItem.issueKey, sessionId: textItem.sessionId,
        outcome: payload.outcome, ...(payload.optionId === undefined ? {} : { optionId: payload.optionId }),
        optionLabel: label, note: payload.note, at,
      })
      expect(yield* readStoredLabel(decision.id), `${reviewId} stored`).toStrictEqual([{
        outcome: payload.outcome, optionId: payload.optionId ?? null, optionLabel: label,
      }])
      saved.push(decision)
    }
    const [rejected, , , , explicit] = saved
    if (rejected === undefined || explicit === undefined) throw new Error("Missing saved decisions")
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE review_decision SET option_label = 'Saját elutasítás' WHERE id = ${explicit.id}`

    const found = yield* search(request, { text: noOption })
    expect(found.map(({ id }) => id), `search text ${noOption}`).toStrictEqual([rejected.id])
    expect(found[0]?.optionLabel).toBe(noOption)
    const labels = Object.fromEntries((yield* search(request, {})).map(({ id, optionLabel }) => [id, optionLabel]))
    expect(labels).toStrictEqual({
      ...Object.fromEntries(saved.map(({ id, optionLabel }) => [id, optionLabel])),
      [explicit.id]: "Saját elutasítás",
      [matchedDecision.id]: matchedDecision.optionLabel,
      ...Object.fromEntries(otherDecisions.map(({ id, optionLabel }) => [id, optionLabel])),
    })
  })))

const Read = Schema.Struct({ status: Schema.Number, body: Schema.String })

const readInNewBun = (folder: string, reviewId: string) => {
  const result = spawnSync(process.execPath, ["--eval", `
    import { Effect, Schema } from "effect"
    import { openBatchStore } from ${JSON.stringify(fileURLToPath(new URL("../reviews/batch/store.ts", import.meta.url)))}
    import { openQueryHttp } from ${JSON.stringify(fileURLToPath(new URL("./http.ts", import.meta.url)))}
    const [folder, reviewId] = Schema.decodeUnknownSync(Schema.Tuple([Schema.String, Schema.String]))(
      process.argv.slice(-2))
    const result = await Effect.runPromise(openBatchStore(folder, Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      const read = (path) => Effect.flatMap(request(path), (response) =>
        Effect.promise(async () => ({ status: response.status, body: await response.text() })))
      return {
        events: yield* read("/api/events"),
        review: yield* read("/api/reviews/" + encodeURIComponent(reviewId)),
        search: yield* read("/api/decisions?text=" + encodeURIComponent(${JSON.stringify(noOption)})),
      }
    })))
    console.log(JSON.stringify(result))
  `, folder, reviewId], { encoding: "utf8", timeout: 10_000 })
  expect(result.error).toBeUndefined()
  expect(result.status, result.stderr).toBe(0)
  const { events, review, search: found } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    events: Read, review: Read, search: Read,
  })))(result.stdout)
  for (const [name, { status }] of Object.entries({ events, review, search: found })) expect(status, name).toBe(200)
  const data = events.body.match(/^data: ?(.+)$/m)?.[1]
  if (data === undefined) throw new Error(`Missing event data: ${events.body}`)
  return {
    snapshot: Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
      kind: Schema.Literal("snapshot"), state: DeskSnapshot,
    })))(data).state,
    review: Schema.decodeUnknownSync(Schema.fromJsonString(SnapshotResponse))(review.body),
    search: Schema.decodeUnknownSync(Schema.fromJsonString(DecisionResults))(found.body).decisions,
  }
}

it.effect("projects a legacy empty rejection into the desk snapshot, the review and search after a Bun restart", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const reviewId = "review-legacy"
    const legacy = yield* openBatchStore(folder, Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      yield* seedDesk(request)
      yield* uploadReview(request, reviewId, { ...textItem, title: "Régi elutasítás" })
      const decision = yield* decideThroughHttp(request, reviewId, { outcome: "rejected", note: "Régi, címke nélküli sor." })
      const sql = yield* SqlClient.SqlClient
      yield* sql`UPDATE review_decision SET option_label = '' WHERE id = ${decision.id}`
      expect(yield* readStoredLabel(decision.id), "legacy row").toStrictEqual([
        { outcome: "rejected", optionId: null, optionLabel: "" },
      ])
      return decision
    }))
    expect(legacy).not.toHaveProperty("optionId")
    const expected = { ...legacy, optionLabel: noOption }

    const restarted = readInNewBun(folder, reviewId)
    expect(restarted.snapshot.decisions.find(({ id }) => id === legacy.id), "snapshot decisions").toStrictEqual(expected)
    expect(restarted.snapshot.decisions.filter(({ id }) => id !== legacy.id), "explicit labels").toStrictEqual([
      otherDecisions[0], matchedDecision, otherDecisions[1],
    ])
    const embedded = restarted.snapshot.reviews.find(({ id }) => id === reviewId)
    expect(embedded?.decisionId, "snapshot review links the projected decision").toBe(legacy.id)
    expect(restarted.review.decision, "GET /api/reviews/:id").toStrictEqual(expected)
    expect(restarted.search.map(({ id, optionLabel }) => ({ id, optionLabel })), "search").toStrictEqual([
      { id: legacy.id, optionLabel: noOption },
    ])
    expect(yield* openBatchStore(folder, readStoredLabel(legacy.id)), "stored row after the reads").toStrictEqual([
      { outcome: "rejected", optionId: null, optionLabel: "" },
    ])
  })))
