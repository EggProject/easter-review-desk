import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { migrate, StoreMigrator } from "@easter-review-desk/storage/storage"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Migrator, SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { withStore } from "./fixtures.ts"
import { releaseSchema } from "./release-records.ts"

const history = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return {
    entries: yield* sql`SELECT migration_id AS id, name, created_at::text AS created, checksum
      FROM effect_sql_migrations ORDER BY created_at, migration_id`,
    metadata: yield* sql`SELECT * FROM desk_migration_history`,
  }
})

it.effect("commits all twelve numbered steps and checksums once on an empty store and retains them across reopen", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const before = yield* withStore(folder, Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      expect(yield* Effect.flip(migrate(migrations.slice(0, 2).reverse()))).toMatchObject({ kind: "BadState" })
      expect(yield* releaseSchema).toEqual([])
      const steps = yield* migrate(migrations)
      expect(steps).toStrictEqual([
        [1, "review"], [2, "lifecycle"], [3, "intake"], [4, "marks"], [5, "batch"], [6, "tasks"],
        [7, "submissions"], [8, "task-updated-at"], [9, "sessions"], [10, "no-option-label"],
        [11, "batch-summary"], [12, "whole-element-marks"],
      ])
      const committed = yield* history
      expect(committed.metadata).toMatchObject([{ version: 1, adopted: 0 }])
      expect(committed.metadata[0]?.digest).toMatch(/^[0-9a-f]{64}$/)
      expect(committed.entries).toMatchObject(migrations.map(({ id, name, checksum }) => ({ id, name, checksum })))
      expect(yield* sql`SELECT name FROM effect_sql_migrations ORDER BY ctid`).toEqual(steps.map(([, name]) => ({ name })))
      yield* sql`INSERT INTO review_identity VALUES ('retained')`
      return committed
    }))
    yield* withStore(folder, Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      expect(yield* migrate(migrations)).toEqual([])
      expect(yield* history).toStrictEqual(before)
      expect(yield* sql`SELECT id FROM review_identity`).toEqual([{ id: "retained" }])
      expect(yield* sql`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()
        AND table_name IN ('review_identity', 'review_round') ORDER BY table_name`)
        .toStrictEqual([{ table_name: "review_identity" }, { table_name: "review_round" }])
    }))
  }))

it.effect.each([11, 12])("rolls back the schema, adoption and checksums after staging step %i", last =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      const store = yield* StoreMigrator
      const sql = yield* SqlClient.SqlClient
      const staged: number[] = []
      const stopped = StoreMigrator.of({
        ...store,
        apply: step => store.apply(step).pipe(Effect.tap(entry => Effect.gen(function* () {
          staged.push(entry.id)
          if (entry.id !== last) return
          const { entries } = yield* history.pipe(Effect.provideService(SqlClient.SqlClient, sql))
          expect(entries).toHaveLength(last)
          expect(entries.at(-1)).toMatchObject({ id: last, checksum: step.checksum })
          return yield* new Migrator.MigrationError({ kind: "Failed", message: "Interrupted before commit" })
        }))),
      })
      const error = yield* Effect.flip(migrate(migrations).pipe(Effect.provideService(StoreMigrator, stopped)))
      expect(error).toMatchObject({ kind: "Failed", cause: { message: "Interrupted before commit" } })
      expect(staged).toEqual(migrations.slice(0, last).map(step => step.id))
      expect(yield* releaseSchema).toEqual([])
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* releaseSchema).toEqual([])
      expect(yield* migrate(migrations)).toHaveLength(12)
      expect((yield* history).entries).toHaveLength(12)
    }))
  }))
