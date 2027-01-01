import { StorageSettings } from "@easter-review-desk/storage/settings"
import { join } from "node:path"
import type { BatchResultRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { writeTransaction } from "../../write-transaction.ts"
import { IntakeFolder } from "../intake/save.ts"
import { BatchRefusal, MissingFrame } from "./errors.ts"
import { readBatch } from "./read.ts"
import { writeFrameResult } from "./results.ts"

export const setFrameResult = Effect.fnUntraced(function* (reviewId: string, frameId: string, request: BatchResultRequest) {
  const { storage } = yield* StorageSettings
  const sql = yield* SqlClient.SqlClient
  const folder = yield* IntakeFolder
  const fs = yield* FileSystem.FileSystem
  return yield* writeTransaction(sql, Effect.gen(function* () {
    const batch = yield* readBatch(reviewId, true)
    const current = batch.frames.find(({ id }) => id === frameId)
    if (current === undefined) return yield* new MissingFrame({ frameId })
    const { verdict } = request
    const note = verdict === "change" ? request.note?.trim() : undefined
    if (verdict === "change" && !note) return yield* new BatchRefusal({ reason: "note" })
    const result = { id: frameId, verdict, ...(note === undefined ? {} : { note }) }
    const removed = verdict === "ok" ? batch.ownMarks.filter(({ marker }) => marker.frameId === frameId) : []
    for (const { marker } of removed) yield* sql`DELETE FROM review_mark WHERE id = ${marker.id}`
    yield* writeFrameResult(reviewId, batch.round, result)
    // Keep the images until the outermost transaction has committed their removal.
    for (const { capture } of removed) {
      if (capture !== null) {
        yield* sql.afterCommit(fs.remove(join(folder, storage.media, capture), { force: true }).pipe(Effect.orDie))
      }
    }
    return { page: current.page, shot: current.shot, ...result }
  }))
})
