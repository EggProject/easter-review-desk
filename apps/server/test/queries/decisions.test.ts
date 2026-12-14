import { DecisionResults } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { accentControl, accentDecision, accentQueries } from "../../../../packages/test-kit/fixtures/decision-accent-search.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openQueryHttp, type QueryRequest } from "./http.ts"
import { at, earlier, matchedDecision, matchingQuery, matchPage, textItem } from "./sample.ts"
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
