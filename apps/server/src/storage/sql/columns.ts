import { Effect } from "effect"
import { SqlClient } from "effect/sql"

// Whether a table has a column; each database keeps its own catalog.
export const hasColumn = Effect.fnUntraced(function* (table: string, column: string) {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql.onDialectOrElse({
    pg: () => sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = ${table} AND column_name = ${column}
    `,
    orElse: () => sql`SELECT name FROM pragma_table_info(${table}) WHERE name = ${column}`,
  })
  return rows.length !== 0
})
