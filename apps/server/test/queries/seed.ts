import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { DateTime, Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { form, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import type { QueryRequest } from "./http.ts"
import { at, matchedDecision, matchPage, otherDecisions, pendingId, pendingNote, textItem } from "./sample.ts"

export const readJson = (response: Response) => Effect.promise((): Promise<unknown> => response.json())

const requireOk = Effect.fnUntraced(function* (response: Response, label: string) {
  const body = yield* readJson(response)
  if (!response.ok) return yield* Effect.die(new Error(`${label}: ${String(response.status)} ${JSON.stringify(body)}`))
  return body
})

const instant = (date: string) => DateTime.toEpochMillis(DateTime.makeUnsafe(date))

export const uploadReview = Effect.fnUntraced(function* (request: QueryRequest, id: string, item: UploadMeta, time: string = at) {
  const sql = yield* SqlClient.SqlClient
  // The intake allocates IDs for new items. Reserve a stable handle so the same fixture works in Chrome.
  yield* sql`INSERT INTO review_identity (id) VALUES (${id}) ON CONFLICT (id) DO NOTHING`
  const response = yield* request("/api/reviews", {
    method: "POST", headers: uploadHeaders, body: form({ ...item, reviewId: id }),
  }, instant(time))
  return Schema.decodeUnknownSync(UploadResponse)(yield* requireOk(response, id))
})

const write = Effect.fnUntraced(function* (request: QueryRequest, id: string, subpath: string, payload: unknown, date: string) {
  const response = yield* request(`/api/reviews/${id}/${subpath}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  }, instant(date))
  return yield* requireOk(response, `${id}/${subpath}`)
})

export const seedDecision = Effect.fnUntraced(function* (request: QueryRequest, decision: Decision, page: string = textItem.page) {
  const { id, reviewId, reviewTitle, issueKey, sessionId, optionId, optionLabel, outcome, note, at: time } = decision
  const { round } = yield* uploadReview(request, reviewId, {
    ...textItem, title: reviewTitle, issueKey, sessionId, page,
    options: optionId === undefined ? [] : [{
      id: optionId, label: optionLabel, description: "Move the button below the heading.", recommended: true,
    }],
  }, time)
  const allocated = Schema.decodeUnknownSync(DecisionSchema)(yield* write(request, reviewId, "decisions", {
    outcome, optionId, note,
  }, time))
  const sql = yield* SqlClient.SqlClient
  // Keep the real writer's round link while giving the decision a stable handle for the shared expectations.
  yield* sql.withTransaction(Effect.gen(function* () {
    yield* sql`UPDATE review_intake SET decision_id = NULL WHERE decision_id = ${allocated.id}`
    yield* sql`UPDATE review_decision SET id = ${id} WHERE id = ${allocated.id}`
    yield* sql`UPDATE review_intake SET decision_id = ${id} WHERE review_id = ${reviewId} AND n = ${round}`
  }))
})

const DecisionSchema = Schema.Struct({ id: Schema.String })

export const seedDesk = Effect.fnUntraced(function* (request: QueryRequest) {
  yield* uploadReview(request, pendingId, textItem)
  yield* write(request, pendingId, "comments", { author: "user", text: pendingNote }, at)
  yield* uploadReview(request, "review-other-pending", { ...textItem, sessionId: "session-two" })
  yield* seedDecision(request, matchedDecision, matchPage)
  yield* Effect.forEach(otherDecisions, (decision) => seedDecision(request, decision), { discard: true })
})
