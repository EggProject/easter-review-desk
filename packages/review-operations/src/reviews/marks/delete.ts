import { StorageSettings } from "@easter-review-desk/storage/settings"
import { join } from "node:path"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { writeTransaction } from "../../write-transaction.ts"
import { IntakeFolder } from "../intake/save.ts"
import { readWritableMark } from "./writable.ts"

export const deleteMark = Effect.fnUntraced(function* (reviewId: string, markerId: string) {
  const { storage } = yield* StorageSettings
  const sql = yield* SqlClient.SqlClient
  const folder = yield* IntakeFolder
  const fs = yield* FileSystem.FileSystem
  return yield* writeTransaction(sql, Effect.gen(function* () {
    const { marker, capture } = yield* readWritableMark(reviewId, markerId)
    yield* sql`DELETE FROM review_mark WHERE id = ${markerId}`
    // Keep the capture until the outermost transaction has committed its removal.
    if (capture !== null) {
      yield* sql.afterCommit(fs.remove(join(folder, storage.media, capture), { force: true }).pipe(Effect.orDie))
    }
    return marker
  }))
})
