import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { migrations } from "../../src/runtime/store.ts"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { migrate, StoreMigrator } from "@easter-review-desk/storage/storage"
import { expectRefusal } from "./migration-fixtures.ts"
import { releaseRecords, releaseSchema, restoreRecords } from "./release-records.ts"
import { testStore } from "./test-store.ts"
import { releaseInputs, restoreRelease, verifyRelease } from "./upgrade-fixture.ts"

it.live("keeps the v0.61.0 records, permissions and media after reopening and hides the retired theme in responses", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const store = () => Layer.mergeAll(
      testStore(folder), MediaFinalizer.layer, ImageService.layer, Layer.succeed(IntakeFolder, folder),
    ).pipe(Layer.provideMerge(BunFileSystem.layer))
    const records = yield* restoreRelease(folder).pipe(Effect.provide(store()))
    yield* migrate(migrations).pipe(Effect.provide(store()))
    yield* Effect.gen(function* () {
      expect(yield* migrate(migrations)).toEqual([])
      const { rows } = yield* releaseRecords
      assertGoldenJson(JSON.parse(JSON.stringify(rows)), records.rows)
      yield* verifyRelease(folder)
    }).pipe(Effect.provide(store()), Effect.scoped)
  }))

const schemaFailure = "Unexpected schema after migration 11"
const rowFailure = "Invalid required field, key or reference after migration 11"
const defects = [
  ["renamed second entry", "Unexpected migration at position 2", "UPDATE effect_sql_migrations SET name = 'other' WHERE migration_id = 2"],
  ["invalid time", "Malformed migration history", "UPDATE effect_sql_migrations SET created_at = 'infinity' WHERE migration_id = 11"],
  ["renamed column", schemaFailure, "ALTER TABLE review_round RENAME COLUMN at TO other"],
  ["extra required column", schemaFailure, "ALTER TABLE review_round ADD COLUMN other text NOT NULL DEFAULT ''",
    "ALTER TABLE review_round ALTER COLUMN other DROP DEFAULT"],
  ["changed trigger", schemaFailure, "ALTER TABLE review_decision DISABLE TRIGGER review_intake_record_decision"],
  ["read-only trigger function", schemaFailure, "ALTER FUNCTION review_intake_record_decision() STABLE"],
  ["unexpected rewrite rule", schemaFailure, "CREATE RULE ignore_decision AS ON INSERT TO review_decision DO INSTEAD NOTHING"],
  ["missing field", rowFailure, "ALTER TABLE review_round ALTER COLUMN at DROP NOT NULL", "UPDATE review_round SET at = NULL"],
  ["duplicate round", rowFailure, "ALTER TABLE review_round DROP CONSTRAINT review_round_pkey CASCADE",
    "INSERT INTO review_round SELECT * FROM review_round WHERE n = 1"],
  ["duplicate decision reference", rowFailure, "ALTER TABLE review_intake DROP CONSTRAINT review_intake_decision_id_key",
    "UPDATE review_intake SET decision_id = (SELECT id FROM review_decision) WHERE n = 2"],
  ["missing update time", "Missing task update time after migration 8",
    "INSERT INTO follow_task (task_id, review_id, n, title, created_at) SELECT 'task', id, 1, 'title', '2026' FROM review_identity"],
  ["stale rejection", "Unconverted rejection label after migration 10",
    "UPDATE review_decision SET outcome = 'rejected', option_label = 'Egyik sem'"],
  ["missing batch summary", "Invalid batch summary after migration 11",
    `UPDATE review_intake SET content = '{"kind":"batch"}' WHERE n = 1`],
] as const

it.live.each(defects)("leaves the v0.61.0 history unadopted on %s", ([, reason, ...statements]) =>
  expectRefusal(Effect.gen(function* () {
    const { records } = yield* releaseInputs
    yield* restoreRecords(records)
    const sql = yield* SqlClient.SqlClient
    for (const statement of statements) yield* sql.unsafe(statement)
    if (reason === rowFailure) {
      // Removing a constraint is necessary to insert these rows. Exercise the row
      // check separately, since startup first rejects the altered schema itself.
      const store = yield* StoreMigrator
      expect(yield* Effect.flip(store.validateRows(migrations.slice(0, 11), "legacy")))
        .toMatchObject({ _tag: "MigrationError", kind: "BadState", message: rowFailure })
    }
  }), reason === rowFailure ? schemaFailure : reason))

it.live("rejects an orphan round in the intact v0.61.0 schema before adoption", () =>
  expectRefusal(Effect.gen(function* () {
    const { records } = yield* releaseInputs
    yield* restoreRecords(records)
    const sql = yield* SqlClient.SqlClient
    yield* sql.withTransaction(Effect.gen(function* () {
      yield* sql`SET LOCAL session_replication_role = 'replica'`
      yield* sql`INSERT INTO review_round (review_id, n, at, summary) VALUES ('missing-parent', 1, '2026', '')`
    }))
    expect(yield* sql`SHOW session_replication_role`).toEqual([{ session_replication_role: "origin" }])
    expect(yield* releaseSchema).toStrictEqual(records.schema)
    expect(yield* sql`SELECT review_id FROM review_round WHERE review_id NOT IN (SELECT id FROM review_identity)`)
      .toEqual([{ review_id: "missing-parent" }])
  }), rowFailure))
