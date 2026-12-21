import { Effect } from "effect"
import { SqlClient, type Statement } from "effect/sql"

export interface Trigger {
  readonly name: string
  // For example: AFTER INSERT ON review_decision
  readonly event: Statement.Fragment
  readonly when?: Statement.Fragment
  // Statements, each ending with a semicolon. NEW names the changed row in both databases.
  readonly body: Statement.Fragment
}

const name = (sql: SqlClient.SqlClient, value: string) => {
  if (!/^[a-z][a-z0-9_]*$/.test(value)) throw new Error(`Invalid trigger name: ${value}`)
  return sql.literal(value)
}

// SQLite keeps the body in the trigger; PostgreSQL runs a row trigger through a PL/pgSQL function of the same name.
export const createTrigger = Effect.fnUntraced(function* ({ name: trigger, event, when, body }: Trigger) {
  const sql = yield* SqlClient.SqlClient
  const id = name(sql, trigger)
  yield* sql.onDialectOrElse({
    pg: () => Effect.gen(function* () {
      yield* sql`CREATE OR REPLACE FUNCTION ${id}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        ${body}
        RETURN NULL;
      END
      $$`
      yield* sql`CREATE TRIGGER ${id} ${event} FOR EACH ROW ${when === undefined ? sql`` : sql`WHEN (${when})`}
      EXECUTE FUNCTION ${id}()`
    }),
    orElse: () => sql`CREATE TRIGGER ${id} ${event}
    ${when === undefined ? sql`` : sql`WHEN ${when}`}
    BEGIN
      ${body}
    END`,
  })
})

export const dropTrigger = Effect.fnUntraced(function* (trigger: string, table: string) {
  const sql = yield* SqlClient.SqlClient
  const id = name(sql, trigger)
  yield* sql.onDialectOrElse({
    pg: () => sql`DROP TRIGGER ${id} ON ${sql(table)}`,
    orElse: () => sql`DROP TRIGGER ${id}`,
  })
})
