import { SessionReviews } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

const decode = Schema.decodeUnknownSync(SessionReviews.fields.reviews)

export const readSessionReviews = Effect.fnUntraced(function* (sessionId: string) {
  const sql = yield* SqlClient.SqlClient
  const reviews = decode(yield* sql`
    SELECT review_id AS id, status FROM review_lifecycle WHERE session_id = ${sessionId} ORDER BY review_id
  `)
  return { reviews }
})
