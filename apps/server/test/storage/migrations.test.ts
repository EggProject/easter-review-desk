import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations, withStore } from "./fixtures.ts"
import { migrate } from "../../src/storage/migrator.ts"

it.effect("applies ordered fixture and review migrations once across reopen", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* withStore(folder, Effect.gen(function* () {
    expect((yield* Effect.exit(migrate([migrations[1], migrations[0]])))._tag).toBe("Failure")
    expect(yield* migrate(migrations)).toEqual([[1, "first"], [2, "second"], [3, "review"]])
  }))
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    expect(yield* migrate(migrations)).toEqual([])
    // Each database keeps the insertion order of a heap table and its own catalog of tables.
    const inserted = sql.onDialectOrElse({ pg: () => sql`ctid`, orElse: () => sql`rowid` })
    expect(yield* sql`SELECT name FROM migration_order ORDER BY ${inserted}`).toEqual([{ name: "first" }, { name: "second" }])
    const tables = sql.onDialectOrElse({
      pg: () => sql`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema()`,
      orElse: () => sql`SELECT name FROM sqlite_master`,
    })
    expect(yield* sql`SELECT name FROM (${tables}) AS stored WHERE name IN ('review_identity', 'review_round') ORDER BY name`)
      .toEqual([{ name: "review_identity" }, { name: "review_round" }])
  }))
})))
