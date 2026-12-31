import { StorageSettings } from "@easter-review-desk/storage/settings"
import { join } from "node:path"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { IntakeFolder } from "../intake/save.ts"
import { readWritableMark } from "./writable.ts"

export const deleteMark = Effect.fnUntraced(function* (reviewId: string, markerId: string) {
  const { storage } = yield* StorageSettings
  const sql = yield* SqlClient.SqlClient
  const folder = yield* IntakeFolder
  const fs = yield* FileSystem.FileSystem
  return yield* Effect.uninterruptible(Effect.gen(function* () {
    const { marker, capture } = yield* sql.withTransaction(Effect.gen(function* () {
      const row = yield* readWritableMark(reviewId, markerId)
      yield* sql`DELETE FROM review_mark WHERE id = ${markerId}`
      return row
    }))
    // Keep the capture available until its row has been durably removed.
    if (capture !== null) yield* fs.remove(join(folder, storage.media, capture), { force: true }).pipe(Effect.orDie)
    return marker
  }))
})
