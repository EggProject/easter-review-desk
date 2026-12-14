import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { saveMedia } from "../../src/storage/media.ts"
import { bytes, prepare, withStore } from "./fixtures.ts"

it.effect("keeps parallel transaction IDs and equal media paths distinct after reopening", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const paths = yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* prepare
    const save = () => saveMedia(folder, bytes, (media) => Effect.gen(function* () {
      const id = randomUUID()
      yield* sql`INSERT INTO fixture_items VALUES (${id}, 'record', ${media})`
      return { id, media }
    }))
    const results = yield* Effect.all([save(), save()], { concurrency: 2 })
    expect(results[0].id).not.toBe(results[1].id)
    expect(results[0].media).not.toBe(results[1].media)
    return results.map((result) => result.media)
  }))
  yield* withStore(folder, Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    for (const path of paths) expect(Array.from(yield* fs.readFile(join(folder, "media", path)))).toEqual(Array.from(bytes))
  }))
})))
