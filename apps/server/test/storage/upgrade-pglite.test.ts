import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { releaseRecords, restoreRecords } from "./release-records.ts"
import { transientTestStore } from "./test-store.ts"
import { releaseInputs } from "./upgrade-fixture.ts"

it.effect("runs only the pending migrations on v0.61.0 and keeps its PostgreSQL schema, history and rows", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const { records } = yield* releaseInputs
    yield* Effect.gen(function* () {
      yield* restoreRecords(records)
      expect(yield* migrate(migrations)).toEqual([[12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"]])
      const { schema, history, rows } = yield* releaseRecords
      assertGoldenJson(schema, records.schema.flatMap(statement => {
        if (statement.startsWith("CREATE TABLE effect_sql_migrations ")) return [
          "CREATE TABLE desk_migration_history (version integer NOT NULL, adopted integer NOT NULL, digest text NOT NULL)",
          statement.slice(0, -1) + ", checksum text)",
        ]
        if (statement.startsWith("ALTER TABLE effect_sql_migrations ")) return [
          "ALTER TABLE desk_migration_history ADD CONSTRAINT desk_migration_history_pkey PRIMARY KEY (version)",
          "ALTER TABLE desk_migration_history ADD CONSTRAINT desk_migration_history_version_check CHECK ((version = 1))",
          statement,
        ]
        return [statement]
      }))
      assertGoldenJson(history.slice(0, 11), records.history)
      expect(history.slice(11)).toMatchObject([
        { migration_id: 12, name: "whole-element-marks" },
        { migration_id: 13, name: "better-auth" }, { migration_id: 14, name: "login-attempts" },
      ])
      assertGoldenJson(JSON.parse(JSON.stringify(rows)), records.rows)
      expect(yield* migrate(migrations)).toEqual([])
      expect(yield* releaseRecords).toStrictEqual({ schema, history, rows })
    }).pipe(Effect.provide(transientTestStore(folder)), Effect.provide(BunFileSystem.layer))
  }))

const whole = { x: 0, y: 0, w: 1, h: 1, anchor: { selector: "#card", text: "" } }

it.effect.each([0, 0xd800].flatMap(code => [false, true].map(marked => ({ code, marked }))))(
  "preserves escaped code unit $code in released review text, marked=$marked", ({ code, marked }) =>
    Effect.gen(function* () {
      const folder = yield* tempFolder
      const { records, review } = yield* releaseInputs
      yield* Effect.gen(function* () {
        yield* restoreRecords(records)
        const sql = yield* SqlClient.SqlClient
        const original = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))(
          records.rows.review_intake[0].content,
        )
        const question = Schema.decodeUnknownSync(Schema.String)(original.question) + String.fromCharCode(code)
        const content = JSON.stringify({ ...original, question, ...(marked ? { markers: [whole] } : {}) })
        yield* sql`UPDATE review_intake SET content = ${content} WHERE review_id = ${review} AND n = 1`
        expect(yield* migrate(migrations)).toEqual([[12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"]])
        expect(yield* migrate(migrations)).toEqual([])
        expect(yield* sql`SELECT content FROM review_intake WHERE review_id = ${review} AND n = 1`).toEqual([{ content }])
      }).pipe(Effect.provide(transientTestStore(folder)), Effect.provide(BunFileSystem.layer))
    }),
)
