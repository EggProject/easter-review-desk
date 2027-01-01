import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { migrate, MigrationFailure, StoreMigrator } from "@easter-review-desk/storage/storage"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient, SqlError } from "effect/sql"
import { prepareStore } from "../../src/runtime/prepare.ts"
import { serve } from "../../src/runtime/serve.ts"
import { migrations, startup } from "../../src/runtime/store.ts"
import { testDatabase } from "../runtime/postgres.ts"
import { withStore } from "./fixtures.ts"
import { expectFailedStartup, snapshot } from "./migration-fixtures.ts"
import { failedStore } from "./migration-layer.ts"
import { restoreRelease } from "./upgrade-fixture.ts"

it.effect.each([12, 13, 14, 15, 16])("never opens a listener or identity connection when migration %i fails",
  version => expectFailedStartup(version, serve))

it.effect.each(["lock", 13] as const)("keeps only the initial diagnostic when rollback also fails after %s", step =>
  Effect.gen(function* () {
    const dataFolder = yield* tempFolder
    // SqlClient turns a failed ROLLBACK into a defect during transaction cleanup.
    const rollback = Effect.orDie(Effect.fail(new SqlError.SqlError({
      reason: new SqlError.ConnectionError({ cause: new Error("private credentials"), message: "private rollback" }),
    })))
    const { layer, events } = failedStore(step, rollback)
    const failure = yield* Effect.flip(prepareStore({ dataFolder, database: testDatabase(dataFolder) })
      .pipe(Effect.provide(layer)))
    expect(failure).toBeInstanceOf(MigrationFailure)
    expect(failure).toMatchObject(step === "lock"
      ? { version: null, reason: "LockTimeoutError" }
      : { version: 13, reason: "ConstraintError" })
    expect(failure.cause).toBeUndefined()
    expect(failure.message).not.toContain("private")
    expect(JSON.stringify(failure)).not.toContain("private")
    expect(events).toStrictEqual(["begin", "lock", "rollback"])
  }))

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
        [12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"],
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

it.effect("rolls back adoption and all checksums if step fifteen leaves a classic theme", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      yield* restoreRelease(folder)
      const before = yield* snapshot
      const store = yield* StoreMigrator
      const sql = yield* SqlClient.SqlClient
      const missed = StoreMigrator.of({
        ...store,
        apply: step => store.apply(step).pipe(Effect.tap(entry => entry.id === 15
          ? Effect.asVoid(sql`UPDATE "user" SET theme = 'klasszikus' WHERE email = 'classic@example.invalid'`)
          : Effect.void)),
      })
      const failure = yield* Effect.flip(migrate(migrations, startup).pipe(Effect.provideService(StoreMigrator, missed)))
      expect(failure).toMatchObject({ version: 15, kind: "BadState", message: "Unconverted account theme after migration 15" })
      expect(yield* snapshot).toStrictEqual(before)
    }))
  }))
