import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { migrate } from "@easter-review-desk/storage/storage"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { withStore } from "./fixtures.ts"
import { expectRefusal, runLegacyTwelfth } from "./migration-fixtures.ts"
import { releaseRecords, restoreRecords } from "./release-records.ts"
import { releaseInputs } from "./upgrade-fixture.ts"
import { markedPage, pending } from "./upgraded-reference.ts"

const legacy = Effect.flatMap(releaseInputs, ({ records }) => restoreRecords(records))

const state = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return {
    ...yield* releaseRecords,
    metadata: yield* sql`SELECT * FROM desk_migration_history`,
    checksums: yield* sql`SELECT checksum FROM effect_sql_migrations ORDER BY migration_id`,
  }
})

it.effect("keeps the original order when the legacy clock was ahead of the next startup", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      yield* legacy
      const sql = yield* SqlClient.SqlClient
      yield* sql`UPDATE effect_sql_migrations SET created_at = now() + interval '1 day' WHERE migration_id = 11`
      const { history } = yield* releaseRecords
      expect(yield* migrate(migrations)).toEqual(pending)
      expect((yield* state).history.slice(0, 11)).toStrictEqual(history)
      expect(yield* migrate(migrations)).toEqual([])
    }))
  }))

it.effect("keeps legacy versions in identifier order when a release clock moved backwards", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const committed = yield* withStore(folder, Effect.gen(function* () {
      yield* legacy
      const sql = yield* SqlClient.SqlClient
      yield* sql`UPDATE effect_sql_migrations SET created_at = now() + interval '1 day' WHERE migration_id = 10`
      const { history } = yield* releaseRecords
      expect(yield* migrate(migrations)).toEqual(pending)
      const upgraded = yield* state
      expect(upgraded.history.slice(0, 11)).toStrictEqual(history)
      expect(yield* sql`SELECT 1 FROM effect_sql_migrations WHERE migration_id = 12 AND created_at <
        (SELECT max(created_at) FROM effect_sql_migrations WHERE migration_id <= 11)`).toStrictEqual([])
      return upgraded
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations)).toStrictEqual([])
      expect(yield* state).toStrictEqual(committed)
    }))
  }))

it.live("rejects a changed adopted timestamp even when legacy times were out of order", () =>
  expectRefusal(Effect.gen(function* () {
    yield* legacy
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE effect_sql_migrations SET created_at = now() + interval '1 day' WHERE migration_id = 10`
    expect(yield* migrate(migrations)).toEqual(pending)
    yield* sql`UPDATE effect_sql_migrations SET created_at = created_at - interval '1 second' WHERE migration_id = 10`
  }), "The recorded migration history or adoption boundary changed"))

it.live("keeps the adopted boundary at eleven if the first required checksum is erased on restart", () =>
  expectRefusal(Effect.gen(function* () {
    yield* legacy
    expect(yield* migrate(migrations)).toEqual(pending)
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE effect_sql_migrations SET checksum = NULL WHERE migration_id = 12`
    expect((yield* state).metadata).toMatchObject([{ version: 1, adopted: 11 }])
  }), "Invalid checksum for migration 12 (whole-element-marks)"))

it.live("rejects a recorded twelfth step with a missed element conversion", () =>
  expectRefusal(Effect.gen(function* () {
    yield* legacy
    yield* runLegacyTwelfth
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE effect_sql_migrations SET created_at = (SELECT min(at::timestamptz) FROM review_round)
      WHERE migration_id = 12`
    yield* sql`UPDATE review_intake SET content = ${JSON.stringify(markedPage)}`
  }), "Unconverted element mark after migration 12"))
