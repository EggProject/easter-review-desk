import { createHash } from "node:crypto"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { saveMedia } from "../../src/storage/media.ts"
import { bytes, prepare, withStore } from "./fixtures.ts"

it.effect("reopens a saved record and media with the same hash", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const path = yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* prepare
    return yield* saveMedia(folder, bytes, (media) => sql`INSERT INTO fixture_items VALUES ('item', 'record', ${media})`.pipe(Effect.as(media)))
  }))
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    const rows = yield* sql<{ id: string; body: string; media: string }>`SELECT * FROM fixture_items`
    expect(rows).toEqual([{ id: "item", body: "record", media: path }])
    expect(createHash("sha256").update(JSON.stringify(rows[0])).digest("hex")).toBe(createHash("sha256").update(JSON.stringify({ id: "item", body: "record", media: path })).digest("hex"))
    const data = yield* fs.readFile(join(folder, "media", path))
    expect(createHash("sha256").update(data).digest("hex")).toBe(createHash("sha256").update(bytes).digest("hex"))
  }))
})))
