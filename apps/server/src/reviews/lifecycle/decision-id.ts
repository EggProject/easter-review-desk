import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

// Call within the transaction that saves the decision so writers reserve distinct IDs.
export const allocateDecisionId = Effect.fnUntraced(function* () {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`
    SELECT printf('D-%04d', COALESCE(MAX(CAST(substr(id, 3) AS INTEGER)), 0) + 1) AS id
    FROM review_decision
  `
  return Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))(row).id
})
