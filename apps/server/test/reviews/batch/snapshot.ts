import { storage } from "../../../src/settings.ts"
import { join } from "node:path"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"

export const snapshot = Effect.fnUntraced(function* (folder: string) {
  const sql = yield* SqlClient.SqlClient
  const fs = yield* FileSystem.FileSystem
  const media = join(folder, storage.media)
  const paths = (yield* fs.readDirectory(media, { recursive: true })).sort()
  const files = yield* Effect.forEach(paths, (path) => Effect.gen(function* () {
    const file = join(media, path)
    if ((yield* fs.stat(file)).type !== "File") return { path }
    return { path, bytes: yield* fs.readFile(file) }
  }))
  return {
    files,
    results: yield* sql`SELECT * FROM review_frame_result ORDER BY review_id, round, frame_id`,
    marks: yield* sql`SELECT * FROM review_mark ORDER BY review_id, n`,
    intake: yield* sql`SELECT * FROM review_intake ORDER BY review_id, n`,
    rounds: yield* sql`SELECT * FROM review_round ORDER BY review_id, n`,
    lifecycle: yield* sql`SELECT * FROM review_lifecycle ORDER BY review_id`,
    decisions: yield* sql`SELECT * FROM review_decision ORDER BY id`,
    comments: yield* sql`SELECT * FROM review_comment ORDER BY review_id, n`,
    identities: yield* sql`SELECT * FROM review_identity ORDER BY id`,
  }
})
