import { StorageSettings } from "@easter-review-desk/storage/settings"
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Context, DateTime, Effect, Schema } from "effect"
import type { Multipart } from "effect/http"
import { SqlClient } from "effect/sql"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { MissingReview } from "../lifecycle/errors.ts"
import { openRound } from "../lifecycle/open-round.ts"
import { earlierDecisions } from "./earlier-decisions.ts"
import { measureUpload, RoundMedia } from "./media.ts"
import { stageUpload } from "./stage.ts"

export class IntakeFolder extends Context.Service<IntakeFolder, string>()("server/reviews/intake/IntakeFolder") {}

const encodeContent = Schema.encodeSync(Schema.fromJsonString(UploadMeta))
const encodeMedia = Schema.encodeSync(RoundMedia)
const decodeRound = Schema.decodeUnknownSync(Schema.Struct({ n: Schema.Int }))

// Unpacks, checks and measures the files, which takes seconds for a large upload. Only the returned write changes the store.
export const prepareSave = Effect.fnUntraced(function* (input: UploadMeta, files: readonly Multipart.PersistedFile[]) {
  const { storage } = yield* StorageSettings
  const folder = yield* IntakeFolder
  const sql = yield* SqlClient.SqlClient
  const finalizer = yield* MediaFinalizer
  const { meta, media: staged } = yield* stageUpload(folder, input, files)
  const { reviewId: existingId, summary, issueKey, page } = meta
  if (existingId !== undefined) {
    const rows = yield* sql`SELECT id FROM review_identity WHERE id = ${existingId}`
    if (rows.length === 0) return yield* new MissingReview({ reviewId: existingId })
  }

  const { warnings, media, publish } = yield* measureUpload(meta, staged)
  const reviewId = existingId ?? randomUUID()
  const content = encodeContent(meta)
  const manifest = encodeMedia(media)
  return sql.withTransaction(Effect.gen(function* () {
    if (existingId === undefined) yield* sql`INSERT INTO review_identity (id) VALUES (${reviewId})`
    const at = DateTime.formatIso(yield* DateTime.now)
    const [row] = yield* sql`
      INSERT INTO review_round (review_id, n, at, summary)
      SELECT ${reviewId}, COALESCE(MAX(n), 0) + 1, ${at}, ${summary ?? ""}
      FROM review_round WHERE review_id = ${reviewId}
      RETURNING n
    `
    const { n: round } = decodeRound(row)
    yield* sql`
      INSERT INTO review_intake (review_id, n, page, content, media)
      VALUES (${reviewId}, ${round}, ${page}, ${content}, ${manifest})
    `
    yield* openRound(reviewId, { ...meta, options: meta.options ?? [] })
    const decisions = yield* earlierDecisions(issueKey, page)
    // Keep all members of a round together and stage on the store's filesystem.
    if (publish !== undefined) yield* finalizer.finalize(publish.staged, join(folder, storage.media, publish.directory))
    return { reviewId, round, ...(summary === undefined ? {} : { summary }), warnings, earlierDecisions: decisions }
  }))
})
