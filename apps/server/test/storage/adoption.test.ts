import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { migrate } from "@easter-review-desk/storage/storage"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { withStore } from "./fixtures.ts"
import { expectRefusal } from "./migration-fixtures.ts"
import { releaseRecords, restoreRecords } from "./release-records.ts"
import { releaseInputs } from "./upgrade-fixture.ts"

const zero = { x: 0, y: 0, w: 0, h: 0 }
const anchor = { selector: "#card", text: "Retained" }
const area = { ...zero, w: 0.6, h: 0.5, anchor }
const markers = (size: number) => [{ ...zero, anchor, w: size, h: size }, area, zero]
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))

const legacy = Effect.fnUntraced(function* (prefix: number, variant: boolean) {
  const { records, review } = yield* releaseInputs
  yield* restoreRecords(records)
  const sql = yield* SqlClient.SqlClient
  const original = decode(records.rows.review_intake[0].content)
  const content = (size: number) => JSON.stringify({
    ...original, question: "Árvíztűrő tükörfúrógép", extra: true, markers: markers(size),
  })
  if (variant) {
    yield* sql`UPDATE review_intake SET content = ${content(prefix === 11 ? 0 : 1)} WHERE review_id = ${review} AND n = 1`
    yield* sql`UPDATE "user" SET name = 'Different name'`
  }
  if (prefix === 12) yield* sql`INSERT INTO effect_sql_migrations (migration_id, name, created_at)
    SELECT 12, 'whole-element-marks', max(created_at) + interval '1 minute' FROM effect_sql_migrations`
  return { review, converted: content(1) }
})

const state = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return {
    ...yield* releaseRecords,
    metadata: yield* sql`SELECT * FROM desk_migration_history`,
    checksums: yield* sql`SELECT checksum FROM effect_sql_migrations ORDER BY migration_id`,
  }
})

it.effect.each([11, 12].flatMap(prefix => [true, false].map(variant => ({ prefix, variant }))))(
  "adopts $prefix released entries without backfilling, preserves all rows on reopen, variant=$variant",
  ({ prefix, variant }) => Effect.gen(function* () {
    const folder = yield* tempFolder
    const upgraded = yield* withStore(folder, Effect.gen(function* () {
      const { review, converted } = yield* legacy(prefix, variant)
      const before = yield* releaseRecords
      expect(yield* migrate(migrations)).toEqual(prefix === 11 ? [[12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"]] : [[13, "better-auth"], [14, "login-attempts"]])
      const after = yield* state
      expect(after.history.slice(0, prefix)).toStrictEqual(before.history)
      expect(after.history).toHaveLength(14)
      expect(after.metadata).toMatchObject([{ version: 1, adopted: prefix }])
      expect(after.checksums).toStrictEqual(migrations.map(step => ({ checksum: step.id <= prefix ? null : step.checksum })))
      expect(after.rows).toStrictEqual({
        ...before.rows,
        review_intake: before.rows.review_intake.map(row => variant && row.review_id === review && row.n === 1
          ? { ...row, content: converted } : row),
      })
      return after
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations)).toEqual([])
      expect(yield* state).toStrictEqual(upgraded)
    }))
  }),
)

it.effect("keeps the original order when the legacy clock was ahead of the next startup", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      yield* legacy(11, false)
      const sql = yield* SqlClient.SqlClient
      yield* sql`UPDATE effect_sql_migrations SET created_at = now() + interval '1 day' WHERE migration_id = 11`
      const { history } = yield* releaseRecords
      expect(yield* migrate(migrations)).toEqual([[12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"]])
      expect((yield* state).history.slice(0, 11)).toStrictEqual(history)
      expect(yield* migrate(migrations)).toEqual([])
    }))
  }))

it.effect("keeps legacy versions in identifier order when a release clock moved backwards", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const committed = yield* withStore(folder, Effect.gen(function* () {
      yield* legacy(11, false)
      const sql = yield* SqlClient.SqlClient
      yield* sql`UPDATE effect_sql_migrations SET created_at = now() + interval '1 day' WHERE migration_id = 10`
      const { history } = yield* releaseRecords
      expect(yield* migrate(migrations)).toEqual([[12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"]])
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
    yield* legacy(11, false)
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE effect_sql_migrations SET created_at = now() + interval '1 day' WHERE migration_id = 10`
    expect(yield* migrate(migrations)).toEqual([[12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"]])
    yield* sql`UPDATE effect_sql_migrations SET created_at = created_at - interval '1 second' WHERE migration_id = 10`
  }), "The recorded migration history or adoption boundary changed"))

it.live("keeps the adopted boundary at eleven if the first required checksum is erased on restart", () =>
  expectRefusal(Effect.gen(function* () {
    yield* legacy(11, true)
    expect(yield* migrate(migrations)).toEqual([[12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"]])
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE effect_sql_migrations SET checksum = NULL WHERE migration_id = 12`
    expect((yield* state).metadata).toMatchObject([{ version: 1, adopted: 11 }])
  }), "Invalid checksum for migration 12 (whole-element-marks)"))

it.live("rejects a recorded twelfth step with a missed element conversion", () =>
  expectRefusal(Effect.gen(function* () {
    yield* legacy(12, false)
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE review_intake SET content = ${JSON.stringify({ markers: markers(0) })}`
  }), "Unconverted element mark after migration 12"))
