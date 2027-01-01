import { storage } from "../../src/settings.ts"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { saveMedia } from "@easter-review-desk/storage/media"
import { bytes, prepare, withStore } from "./fixtures.ts"

it.effect("reopens a saved record and media with the same hash", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const saved = yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* prepare
    const path = yield* saveMedia(folder, bytes, (media) => sql`INSERT INTO fixture_items VALUES ('item', 'record', ${media})`.pipe(Effect.as(media)))
    const rows = yield* sql<{ id: string; body: string; media: string }>`SELECT * FROM fixture_items`
    const row = rows[0]
    if (row === undefined) throw new Error("The saved record is missing")
    return { path, hash: createHash("sha256").update(JSON.stringify(row)).digest("hex") }
  }))
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    const rows = yield* sql<{ id: string; body: string; media: string }>`SELECT * FROM fixture_items`
    const row = rows[0]
    if (row === undefined) throw new Error("The reopened record is missing")
    expect(createHash("sha256").update(JSON.stringify(row)).digest("hex")).toBe(saved.hash)
    const data = yield* fs.readFile(join(folder, storage.media, saved.path))
    expect(createHash("sha256").update(data).digest("hex")).toBe(createHash("sha256").update(bytes).digest("hex"))
  }))
})))
