import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

const decode = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ id: Schema.String })))

// The number after "D-", read like SQLite's CAST: its leading digits, or zero when there are none.
export const decisionNumber = (id: string) => Number(/^\s*[+-]?\d+/.exec(id.slice(2))?.[0] ?? 0)

// Call within the transaction that saves the decision so writers reserve distinct IDs.
export const allocateDecisionId = Effect.fnUntraced(function* () {
  const sql = yield* SqlClient.SqlClient
  const ids = decode(yield* sql`SELECT id FROM review_decision`)
  const next = ids.reduce((highest, { id }) => Math.max(highest, decisionNumber(id)), 0) + 1
  return `D-${String(next).padStart(4, "0")}`
})
