import { config, storage } from "../../src/settings.ts"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem } from "effect"
import { migrate } from "@easter-review-desk/storage/storage"
import { migrations } from "../../src/runtime/store.ts"
import { migrationConnections } from "./migration-layer.ts"
import { SqlClient } from "effect/sql"
import { saveMedia } from "@easter-review-desk/storage/media"
import { bytes, prepare, withStore } from "./fixtures.ts"

it.effect("keeps parallel transaction IDs and equal media paths distinct after reopening", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const results = yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* prepare
    yield* sql`CREATE TABLE fixture_writes (id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, media TEXT NOT NULL)`
    const save = () => saveMedia(folder, bytes, (media) => Effect.gen(function* () {
      const rows = yield* sql<{ id: number }>`INSERT INTO fixture_writes (media) VALUES (${media}) RETURNING id`
      const row = rows[0]
      if (row === undefined) throw new Error("The inserted row is missing")
      return { id: row.id, media }
    }))
    const results = yield* Effect.all([save(), save()], { concurrency: config.tests.pairConcurrency })
    expect(results[0].id).not.toBe(results[1].id)
    expect(results[0].media).not.toBe(results[1].media)
    return results
  }))
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    expect(yield* sql<{ id: number; media: string }>`SELECT id, media FROM fixture_writes ORDER BY id`).toEqual([...results].sort((a, b) => a.id - b.id))
    for (const result of results) expect(Array.from(yield* fs.readFile(join(folder, storage.media, result.media)))).toEqual(Array.from(bytes))
  }))
})))

const pending = [[12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"]]
const errors = {
  history: "Unexpected migration at position 12",
  checksum: "Invalid checksum for migration 12 (whole-element-marks)",
  schema: "Changed schema",
  data: "Changed data",
}

it.effect.each(["commit", "rollback", "history", "checksum", "schema", "data"] as const)(
  "makes the second startup wait through the first transaction and recheck after %s", outcome =>
    Effect.gen(function* () {
      const pair = yield* migrationConnections(outcome)
      const first = yield* Effect.forkScoped(migrate(migrations).pipe(Effect.provide(pair.first.layer)))
      expect(yield* pair.finishing).toBe(outcome === "rollback" ? "rollback" : "commit")
      const second = yield* Effect.forkScoped(migrate(migrations).pipe(Effect.provide(pair.second.layer)))
      yield* pair.waiting
      yield* Effect.yieldNow
      expect(pair.second.events).toStrictEqual(["begin", "waiting"])
      expect(pair.commits).toStrictEqual([])
      expect(pair.state().entries).toHaveLength(11)
      expect(pair.state().schema).toBe("legacy")
      yield* pair.finish
      if (outcome === "rollback") {
        expect(yield* Effect.flip(Fiber.join(first))).toMatchObject({ message: "Cancelled before commit" })
        expect(yield* Fiber.join(second)).toEqual(pending)
        expect(pair.second.events).toStrictEqual([
          "begin", "waiting", "locked", "read 11", "schema 11", "data 11", "adopt", "apply 12", "apply 13", "apply 14",
          "apply 15", "apply 16", "record",
          "read 16", "schema 16", "data 16", "start commit", "commit",
        ])
      } else {
        expect(yield* Fiber.join(first)).toEqual(pending)
        const read = ["begin", "waiting", "locked", "read 16"]
        if (outcome === "commit") {
          expect(yield* Fiber.join(second)).toEqual([])
          expect(pair.second.events).toStrictEqual([...read, "schema 16", "data 16", "start commit", "commit"])
        } else {
          expect(yield* Effect.flip(Fiber.join(second))).toMatchObject({ kind: "BadState", message: errors[outcome] })
          const checks = outcome === "schema" ? ["schema 16"] : outcome === "data" ? ["schema 16", "data 16"] : []
          expect(pair.second.events).toStrictEqual([...read, ...checks, "start rollback", "rollback"])
        }
      }
      expect(pair.commits).toStrictEqual([12, 13, 14, 15, 16])
      expect(pair.state()).toMatchObject({ schema: "current", metadata: { version: 1, adopted: 11 } })
      expect(pair.state().entries.map(row => row.id)).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])
      expect(pair.state().entries.at(11)).toMatchObject({
        name: outcome === "history" ? "changed" : "whole-element-marks",
        checksum: outcome === "checksum" ? "changed" : migrations.at(11)?.checksum,
      })
      expect(pair.state().entries.slice(12)).toMatchObject(migrations.slice(12).map(({ id, name, checksum }) => ({ id, name, checksum })))
    }),
)
