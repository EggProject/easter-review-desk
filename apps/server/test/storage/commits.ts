import { PgliteClient } from "@effect/sql-pglite"
import { Effect } from "effect"

// A read on PGlite's single connection can wait for COMMIT, or see an unfinished write.
// PostgreSQL delivers NOTIFY only after commit. Sample the count without starting a query.
export const observeCommits = Effect.fnUntraced(function* (table: "submission" | "follow_task") {
  const sql = yield* PgliteClient.PgliteClient
  const counts = new Map<string, number>()
  const count = (id: string) => counts.get(id) ?? 0
  yield* Effect.acquireRelease(
    Effect.promise(() => sql.pglite.listen("test_commit", (id) => { counts.set(id, count(id) + 1) })),
    (unlisten) => Effect.promise(() => unlisten()),
  )
  yield* Effect.acquireRelease(
    sql`
      CREATE FUNCTION report_test_commit() RETURNS TRIGGER LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM pg_notify('test_commit', to_jsonb(NEW)->>TG_ARGV[0]);
        RETURN NEW;
      END $$
    `,
    () => sql`DROP FUNCTION report_test_commit()`.pipe(Effect.orDie),
  )
  const report = table === "submission" ? sql`report_test_commit('id')` : sql`report_test_commit('task_id')`
  yield* Effect.acquireRelease(
    sql`CREATE TRIGGER test_write AFTER INSERT OR UPDATE ON ${sql(table)} FOR EACH ROW EXECUTE FUNCTION ${report}`,
    () => sql`DROP TRIGGER test_write ON ${sql(table)}`.pipe(Effect.orDie),
  )
  return count
})
