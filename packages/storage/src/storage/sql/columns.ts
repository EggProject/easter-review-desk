import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export const hasColumn = Effect.fnUntraced(function* (table: string, column: string) {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = ${table} AND column_name = ${column}
  `
  return rows.length !== 0
})
