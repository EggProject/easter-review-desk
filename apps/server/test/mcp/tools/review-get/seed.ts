import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import type { DecisionRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { DecisionResponse, MarkerResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import type { RequestFixture } from "./server.ts"

export const uploadAs = Effect.fnUntraced(function* (
  request: RequestFixture, id: string, meta: object, makeForm: (meta: object) => FormData,
) {
  const sql = yield* SqlClient.SqlClient
  // The intake allocates IDs, so reserve stable handles for the wire goldens.
  yield* sql`INSERT INTO review_identity (id) VALUES (${id})`
  return yield* upload(request, makeForm({ ...meta, reviewId: id }), id)
})

export const decide = Effect.fnUntraced(function* (request: RequestFixture, id: string, input: DecisionRequest) {
  const response = yield* post(request, reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(id)), input)
  const body = yield* json(response)
  expect(response.status, JSON.stringify(body)).toBe(200)
  return Schema.decodeUnknownSync(DecisionResponse)(body)
})

export const post = (request: RequestFixture, path: string, payload?: unknown) =>
  request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) })

export const saveMark = Effect.fnUntraced(function* (request: RequestFixture, id: string, payload: object) {
  const response = yield* post(request, reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(id)), payload)
  const body = yield* json(response)
  expect(response.status, JSON.stringify(body)).toBe(200)
  return Schema.decodeUnknownSync(MarkerResponse)(body)
})
