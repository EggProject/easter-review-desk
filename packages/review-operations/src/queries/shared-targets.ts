import { sharedTargets } from "@easter-review-desk/submission-access/targets"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

const decodeTargets = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  sessionId: Schema.NullOr(Schema.String),
  issueKey: Schema.NullOr(Schema.String),
})))

// openRound updates these labels with the intake. PostgreSQL need not decode the review text.
export const readSharedTargets = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`
    SELECT session_id AS "sessionId", issue_key AS "issueKey" FROM review_lifecycle l
    WHERE EXISTS (SELECT 1 FROM review_intake i WHERE i.review_id = l.review_id)
    UNION ALL
    SELECT session_id, issue_key FROM submission
  `
  return sharedTargets(decodeTargets(rows))
})
