import type { DecisionRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { DecisionResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { json, upload } from "../../../../server/test/reviews/intake/requests.ts"
import { send } from "../../../../server/test/reviews/marks/requests.ts"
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
  const response = yield* send(request, `${id}/decisions`, "POST", input)
  const body = yield* json(response)
  expect(response.status, JSON.stringify(body)).toBe(200)
  return Schema.decodeUnknownSync(DecisionResponse)(body)
})
