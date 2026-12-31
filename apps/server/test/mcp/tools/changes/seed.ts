import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import type { DecisionRequest, UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { DecisionResponse, SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { DecisionRow } from "@easter-review-desk/mcp-contract/decision-row"
import { expect } from "@effect/vitest"
import { Effect, Schema, Struct } from "effect"
import { SqlClient } from "effect/sql"
import { json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import type { QueryRequest } from "./http.ts"

const decodeSnapshot = Schema.decodeUnknownSync(Schema.Union(SnapshotResponse.members.map(({ fields }) =>
  Schema.Struct(Struct.pick(fields, ["id", "kind", "status", "comments", "decision", "markers", "rounds"])),
)))
const decodeDecision = Schema.decodeUnknownSync(DecisionResponse)
const decodeDecisions = Schema.decodeUnknownSync(Schema.Struct({ decisions: Schema.Array(DecisionRow) }))

export const uploadAs = Effect.fnUntraced(function* (
  request: QueryRequest, id: string, meta: UploadMeta, makeForm: (meta: object) => FormData,
) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`INSERT INTO review_identity (id) VALUES (${id}) ON CONFLICT (id) DO NOTHING`
  return yield* upload(request, makeForm({ ...meta, reviewId: id }), id)
})

export const decide = Effect.fnUntraced(function* (request: QueryRequest, id: string, input: DecisionRequest) {
  const response = yield* request(reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(id)), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  })
  const body = yield* json(response)
  expect(response.status, JSON.stringify(body)).toBe(200)
  return decodeDecision(body)
})

export const readSnapshot = Effect.fnUntraced(function* (request: QueryRequest, id: string) {
  const response = yield* request(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(id)))
  const body = yield* json(response)
  expect(response.status, JSON.stringify(body)).toBe(200)
  return decodeSnapshot(body)
})

export const readDecisions = Effect.fnUntraced(function* (request: QueryRequest) {
  const response = yield* request(queriesRoutes.searchDecisions)
  const body = yield* json(response)
  expect(response.status, JSON.stringify(body)).toBe(200)
  return decodeDecisions(body).decisions
})
