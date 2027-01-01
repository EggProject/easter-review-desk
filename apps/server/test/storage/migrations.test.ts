import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { reviewMigration } from "@easter-review-desk/storage/review"
import { migrate, StoreMigrator } from "@easter-review-desk/storage/storage"
import { PgliteMigrator } from "@effect/sql-pglite"
import { expect, it } from "@effect/vitest"
import { Cause, Effect, Exit } from "effect"
import { Migrator, SqlClient } from "effect/sql"
import { migrations, startup } from "../../src/runtime/store.ts"
import { withStore } from "./fixtures.ts"
import { snapshot } from "./migration-fixtures.ts"
import { releaseRecords, releaseSchema } from "./release-records.ts"
import { releaseInputs, restoreRelease } from "./upgrade-fixture.ts"
import { issuedChecksums, pending, upgradedRows, upgradedSchema } from "./upgraded-reference.ts"

const history = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return {
    entries: yield* sql`SELECT migration_id AS id, name, created_at::text AS created, checksum
      FROM effect_sql_migrations ORDER BY created_at, migration_id`,
    metadata: yield* sql`SELECT * FROM desk_migration_history`,
  }
})

it.effect("commits all sixteen numbered steps and checksums once on an empty store and retains them across reopen", () =>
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
        [11, "batch-summary"], [12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"],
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

it.effect("adopts the original first review migration and applies only steps two through sixteen", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      expect(yield* PgliteMigrator.run({ loader: Migrator.fromRecord({ "1_review": reviewMigration }) }))
        .toStrictEqual([[1, "review"]])
      yield* sql`INSERT INTO review_identity VALUES ('retained')`
      yield* sql`INSERT INTO review_round (review_id, n, at, summary) VALUES ('retained', 1, '2020-01-01', 'Original')`
      const [legacy] = yield* sql`SELECT migration_id AS id, name, created_at::text AS created FROM effect_sql_migrations`
      yield* sql`SET quote_all_identifiers TO on`
      const pending = migrations.slice(1)
      expect(yield* migrate(migrations)).toStrictEqual(pending.map(({ id, name }) => [id, name]))
      const committed = yield* history
      expect(committed.metadata).toMatchObject([{ version: 1, adopted: 1 }])
      expect(committed.entries).toMatchObject([
        { ...legacy, checksum: null }, ...pending.map(({ id, name, checksum }) => ({ id, name, checksum })),
      ])
      expect(yield* sql`SELECT review_id, summary FROM review_round`).toStrictEqual([{ review_id: "retained", summary: "Original" }])
      expect(yield* migrate(migrations)).toStrictEqual([])
      expect(yield* history).toStrictEqual(committed)
      expect(yield* sql`SHOW quote_all_identifiers`).toStrictEqual([{ quote_all_identifiers: "on" }])
    }))
  }))

it.effect("uses the active schema name literally when upgrading separate schemas on one connection", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* sql`CREATE SCHEMA "review tests"`
      yield* sql`CREATE SCHEMA "mixed.dot"`
      yield* sql`CREATE SCHEMA "Desk"`
      yield* sql`CREATE SCHEMA "12345"`
      for (const name of ["review tests", "mixed.dot", "Desk", "12345"]) {
        yield* sql`SELECT set_config('search_path', quote_ident(${name}), false)`
        expect(yield* migrate(migrations)).toHaveLength(16)
        expect((yield* history).entries).toHaveLength(16)
        expect(yield* migrate(migrations)).toStrictEqual([])
      }
    }))
  }))

it.effect.each([11, 12, 13, 14, 15, 16])("rolls back the schema, adoption and checksums after staging step %i", last =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      const store = yield* StoreMigrator
      const sql = yield* SqlClient.SqlClient
      yield* sql`SET quote_all_identifiers TO on`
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
      expect(yield* sql`SHOW quote_all_identifiers`).toStrictEqual([{ quote_all_identifiers: "on" }])
      expect(staged).toEqual(migrations.slice(0, last).map(step => step.id))
      expect(yield* releaseSchema).toEqual([])
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* releaseSchema).toEqual([])
      expect(yield* migrate(migrations)).toHaveLength(16)
      expect((yield* history).entries).toHaveLength(16)
    }))
  }))

it.effect.each([
  { source: "empty", step: 15 }, { source: "v0.61.0", step: 15 },
  { source: "empty", step: 16 }, { source: "v0.61.0", step: 16 },
] as const)("resumes the full upgrade after interruption at step $step on $source", ({ source, step: interruptedStep }) =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const { records } = yield* releaseInputs
    const empty = source === "empty"
    const before = yield* withStore(folder, Effect.gen(function* () {
      if (!empty) yield* restoreRelease(folder)
      const initial = yield* snapshot
      if (empty) expect(initial).toStrictEqual({ schema: [], rows: [] })
      const store = yield* StoreMigrator
      const sql = yield* SqlClient.SqlClient
      const interrupted = StoreMigrator.of({
        ...store,
        apply: step => store.apply(step).pipe(Effect.tap(entry => Effect.gen(function* () {
          if (entry.id !== interruptedStep) return
          expect(entry.checksum).toBe(issuedChecksums[interruptedStep === 15 ? 3 : 4])
          if (interruptedStep === 16) expect(yield* sql`SELECT * FROM extension_connection`).toStrictEqual([])
          expect(yield* sql`SELECT theme FROM "user" ORDER BY email`).toStrictEqual(empty ? [] :
            [{ theme: "eggproject" }, { theme: "eggproject" }, { theme: null }])
          return yield* Effect.interrupt
        }))),
      })
      const result = yield* Effect.exit(migrate(migrations, startup).pipe(Effect.provideService(StoreMigrator, interrupted)))
      expect(Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)).toBe(true)
      expect(yield* snapshot).toStrictEqual(initial)
      return initial
    }))
    const after = yield* withStore(folder, Effect.gen(function* () {
      expect(yield* snapshot).toStrictEqual(before)
      const steps = [...records.history.map(row => [row.migration_id, row.name]), ...pending]
      expect(yield* migrate(migrations, startup)).toStrictEqual(empty ? steps : pending)
      const completed = yield* history
      expect(completed.metadata).toMatchObject([{ version: 1, adopted: empty ? 0 : 11 }])
      expect(completed.entries.map(({ id, name }) => [id, name])).toStrictEqual(steps)
      expect(completed.entries.map(row => row.checksum)).toStrictEqual([
        ...migrations.slice(0, 11).map(step => empty ? step.checksum : null), ...issuedChecksums,
      ])
      const committed = yield* snapshot
      expect(committed.schema).toStrictEqual(upgradedSchema(records))
      for (const [table, rows] of committed.rows) {
        if (table === "desk_migration_history" || table === "effect_sql_migrations") continue
        if (empty || !Object.hasOwn(records.rows, table)) expect(rows, table).toStrictEqual([])
      }
      if (!empty) {
        const saved = yield* releaseRecords
        expect(saved.history.slice(0, 11)).toStrictEqual(records.history)
        assertGoldenJson(JSON.parse(JSON.stringify(saved.rows)), upgradedRows(records))
      }
      return committed
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations, startup)).toStrictEqual([])
      expect(yield* snapshot).toStrictEqual(after)
    }))
  }))
