import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { migrations, startup } from "../../src/runtime/store.ts"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { migrate, StoreMigrator } from "@easter-review-desk/storage/storage"
import { expectRefusal, runLegacyTwelfth, snapshot } from "./migration-fixtures.ts"
import { releaseRecords, releaseSchema, restoreRecords } from "./release-records.ts"
import { openQueryHttp, type QueryRequest } from "../queries/http.ts"
import { testStore } from "./test-store.ts"
import { releaseInputs, restoreRelease, uploadMarkedRounds, verifyRelease } from "./upgrade-fixture.ts"
import { issuedChecksums, markedPage, markedText, pending, upgradedPage, upgradedRows, upgradedSchema } from "./upgraded-reference.ts"

const encode = Schema.encodeSync(Schema.fromJsonString(UploadMeta))
const readSnapshot = Effect.fnUntraced(function* (request: QueryRequest, reviewId: string) {
  const response = yield* request("/api/reviews/" + reviewId)
  expect(response.status).toBe(200)
  return Schema.decodeUnknownSync(SnapshotResponse)(yield* json(response))
})

const variant = Effect.fnUntraced(function* (folder: string) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`UPDATE "user" SET name = 'Different name'`
  const { request } = yield* openQueryHttp
  const { page, text } = yield* uploadMarkedRounds(folder)
  const original = yield* readSnapshot(request, page)
  const passage = yield* readSnapshot(request, text)
  const markers = (item: typeof markedPage | typeof markedText) =>
    item.markers.map(mark => ({ ...mark, id: "agent-1-" + String(mark.n) }))
  expect(original.markers).toStrictEqual(markers(markedPage))
  expect(passage.markers).toStrictEqual(markers(markedText))
  expect(yield* sql`SELECT content FROM review_intake WHERE review_id = ${page}`)
    .toStrictEqual([{ content: encode(markedPage) }])
  return { page: { ...original, markers: markers(upgradedPage) }, passage }
})

const scenarios = [11, 12].flatMap(prefix => [false, true].map(extra => ({ prefix, extra })))
it.live.each(scenarios)("adopts $prefix released entries and reopens every record and HTTP response, extra=$extra",
  ({ prefix, extra }) => Effect.gen(function* () {
    const folder = yield* tempFolder
    const store = () => Layer.mergeAll(
      testStore(folder), MediaFinalizer.layer, ImageService.layer, Layer.succeed(IntakeFolder, folder),
    ).pipe(Layer.provideMerge(BunFileSystem.layer))
    const { before, records, additional } = yield* Effect.gen(function* () {
      const records = yield* restoreRelease(folder)
      const additional = extra ? yield* variant(folder) : undefined
      if (prefix === 12) yield* runLegacyTwelfth
      const before = yield* releaseRecords
      if (additional) {
        expect(before.rows.review_intake.find(row => row.review_id === additional.page.id)?.content)
          .toBe(encode(prefix === 11 ? markedPage : upgradedPage))
      }
      expect(before.history).toHaveLength(prefix)
      expect(before.history.slice(0, 11)).toStrictEqual(records.history)
      expect(before.schema).toStrictEqual(records.schema)
      return { before, records, additional }
    }).pipe(Effect.provide(store()), Effect.scoped)

    const committed = yield* Effect.gen(function* () {
      expect(yield* releaseRecords).toStrictEqual(before)
      const steps = pending.slice(prefix - 11)
      expect(yield* migrate(migrations, startup)).toStrictEqual(steps)
      const { schema, history, rows } = yield* releaseRecords
      expect(schema).toStrictEqual(upgradedSchema(records))
      expect(history.slice(0, prefix)).toStrictEqual(before.history)
      expect(history.slice(prefix)).toMatchObject(steps.map(([migration_id, name]) => ({ migration_id, name })))
      const sql = yield* SqlClient.SqlClient
      expect(yield* sql`SELECT version, adopted FROM desk_migration_history`).toStrictEqual([{ version: 1, adopted: prefix }])
      expect(yield* sql`SELECT checksum FROM effect_sql_migrations ORDER BY migration_id`).toStrictEqual([
        ...before.history.map(() => ({ checksum: null })),
        ...issuedChecksums.slice(prefix - 11).map(checksum => ({ checksum })),
      ])
      const reference = upgradedRows(records)
      if (additional) {
        expect(rows).toStrictEqual({
          ...before.rows,
          user: before.rows.user.map((row, index) => ({ ...row, theme: reference.user[index]?.theme })),
          review_intake: before.rows.review_intake.map(row => row.review_id === additional.page.id
            ? { ...row, content: encode(upgradedPage) } : row),
        })
      } else assertGoldenJson(JSON.parse(JSON.stringify(rows)), reference)
      return yield* snapshot
    }).pipe(Effect.provide(store()))
    yield* Effect.gen(function* () {
      expect(yield* migrate(migrations, startup)).toStrictEqual([])
      expect(yield* snapshot).toStrictEqual(committed)
      if (additional) {
        const { request } = yield* openQueryHttp
        expect(yield* readSnapshot(request, additional.page.id)).toStrictEqual(additional.page)
        expect(yield* readSnapshot(request, additional.passage.id)).toStrictEqual(additional.passage)
      }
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
