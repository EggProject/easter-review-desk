import { Session } from "@easter-review-desk-mcp/contract/domain/session"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

const decodeSessions = Schema.decodeUnknownSync(Schema.Array(Session))

export const saveSession = Effect.fnUntraced(function* ({ id, folder }: Session) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    INSERT INTO session (id, folder) VALUES (${id}, ${folder})
    ON CONFLICT (id) DO UPDATE SET folder = excluded.folder
  `.pipe(Effect.orDie)
  return { id, folder }
})

export const readSession = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  const [session] = decodeSessions(yield* sql`SELECT id, folder FROM session WHERE id = ${id}`.pipe(Effect.orDie))
  return session
})
