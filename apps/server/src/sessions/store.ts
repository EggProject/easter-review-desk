import { SessionIdentity } from "@easter-review-desk-mcp/contract/http/sessions/group"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

const decodeSessions = Schema.decodeUnknownSync(Schema.Array(SessionIdentity))

export const saveSession = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    INSERT INTO session (id) VALUES (${id}) ON CONFLICT (id) DO NOTHING
  `.pipe(Effect.orDie)
  return { id }
})

export const readSession = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  const [session] = decodeSessions(yield* sql`SELECT id FROM session WHERE id = ${id}`.pipe(Effect.orDie))
  return session
})
