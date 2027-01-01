import { storage } from "../../src/settings.ts"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { saveMedia } from "@easter-review-desk/storage/media"
import { bytes, prepare, withStore } from "./fixtures.ts"

it.effect("keeps the moved file and no row when the commit fails", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    yield* prepare
    yield* sql`CREATE TABLE fixture_owner (id TEXT PRIMARY KEY)`
    yield* sql`CREATE TABLE fixture_owned (owner TEXT NOT NULL REFERENCES fixture_owner(id) DEFERRABLE INITIALLY DEFERRED, media TEXT NOT NULL)`
    const result = yield* Effect.exit(saveMedia(folder, bytes, (media) => sql`INSERT INTO fixture_owned (owner, media) VALUES ('missing', ${media})`))
    expect(result._tag).toBe("Failure")
    expect(yield* sql`SELECT * FROM fixture_owned`).toEqual([])
    const entries = yield* fs.readDirectory(join(folder, storage.media))
    expect(entries).toHaveLength(1)
    const name = entries[0]
    if (name === undefined) throw new Error("The moved media file is missing")
    expect(name.endsWith(".tmp")).toBe(false)
    expect(Array.from(yield* fs.readFile(join(folder, storage.media, name)))).toEqual(Array.from(bytes))
    const next = yield* saveMedia(folder, bytes, (media) => sql`INSERT INTO fixture_items VALUES ('item', 'record', ${media})`.pipe(Effect.as(media)))
    expect(yield* sql`SELECT media FROM fixture_items`).toEqual([{ media: next }])
  }))
})))
