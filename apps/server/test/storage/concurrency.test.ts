import { config, storage } from "../../src/config.ts"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { saveMedia } from "../../src/storage/media.ts"
import { bytes, prepare, withStore } from "./fixtures.ts"

it.effect("keeps parallel transaction IDs and equal media paths distinct after reopening", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const results = yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* prepare
    const id = sql.onDialectOrElse({
      pg: () => sql`id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY`,
      orElse: () => sql`id INTEGER PRIMARY KEY AUTOINCREMENT`,
    })
    yield* sql`CREATE TABLE fixture_writes (${id}, media TEXT NOT NULL)`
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
