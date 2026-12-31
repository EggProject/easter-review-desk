import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { migrate, StoreMigrator } from "@easter-review-desk/storage/storage"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { serve } from "../../src/runtime/serve.ts"
import { migrations, startup } from "../../src/runtime/store.ts"
import { withStore } from "./fixtures.ts"
import { expectFailedStartup, snapshot } from "./migration-fixtures.ts"

it.effect.each([12, 13, 14])("never opens a listener or identity connection when migration %i fails",
  version => expectFailedStartup(version, serve))

it.effect("rolls back every pending conversion, table and checksum when the existing counter is incompatible", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const content = (size: number) => JSON.stringify({
      markers: [{ x: 0, y: 0, w: size, h: size, anchor: { selector: "#card" } }],
    })
    const before = yield* withStore(folder, Effect.gen(function* () {
      yield* migrate(migrations.slice(0, 11))
      const sql = yield* SqlClient.SqlClient
      yield* sql`INSERT INTO review_identity VALUES ('retained')`
      yield* sql`INSERT INTO review_round VALUES ('retained', 1, '2026-01-01T00:00:00.000Z', '')`
      yield* sql`INSERT INTO review_intake (review_id, n, page, content, media)
        VALUES ('retained', 1, '', ${content(0)}, '{"files":[],"pictures":[]}')`
      yield* sql`CREATE TABLE desk_attempt (email TEXT PRIMARY KEY, attempts INTEGER NOT NULL, until_ms INTEGER NOT NULL)`
      yield* sql`INSERT INTO desk_attempt VALUES ('reader@example.invalid', 3, 5000)`
      const initial = yield* snapshot
      const store = yield* StoreMigrator
      const staged: number[] = []
      const failure = yield* Effect.flip(migrate(migrations, startup).pipe(Effect.provideService(StoreMigrator, {
        ...store,
        apply: step => store.apply(step).pipe(Effect.tap(entry => Effect.gen(function* () {
          staged.push(entry.id)
          expect(entry.checksum).toBe(step.checksum)
          expect(yield* sql`SELECT content FROM review_intake`).toStrictEqual([{ content: content(1) }])
          if (step.id === 13) expect(yield* sql`SELECT id FROM "user"`).toStrictEqual([])
        }))),
      })))
      expect(failure).toMatchObject({ version: 14, kind: "BadState" })
      expect(staged).toStrictEqual([12, 13])
      expect(yield* snapshot).toStrictEqual(initial)
      return initial
    }))
    const repaired = yield* withStore(folder, Effect.gen(function* () {
      expect(yield* snapshot).toStrictEqual(before)
      const sql = yield* SqlClient.SqlClient
      yield* sql`ALTER TABLE desk_attempt ALTER COLUMN until_ms TYPE bigint`
      expect(yield* migrate(migrations, startup)).toStrictEqual([
        [12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"],
      ])
      expect(yield* sql`SELECT content FROM review_intake`).toStrictEqual([{ content: content(1) }])
      expect(yield* sql`SELECT attempts, until_ms::text FROM desk_attempt WHERE email = 'reader@example.invalid'`)
        .toStrictEqual([{ attempts: 3, until_ms: "5000" }])
      expect(yield* sql`SELECT migration_id AS id, checksum FROM effect_sql_migrations ORDER BY migration_id`)
        .toStrictEqual(migrations.map(({ id, checksum }) => ({ id, checksum })))
      return yield* snapshot
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations, startup)).toStrictEqual([])
      expect(yield* snapshot).toStrictEqual(repaired)
    }))
  }))
