import { join } from "node:path"
import { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { expect } from "@effect/vitest"
import { DateTime, Effect, FileSystem, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { storage } from "../../../../src/config.ts"
import { writeFrameResult } from "../../../../src/reviews/batch/results.ts"
import { measureUpload, RoundMedia } from "../../../../src/reviews/intake/media.ts"
import { allocateDecisionId } from "../../../../src/reviews/lifecycle/decision-id.ts"
import { openRound } from "../../../../src/reviews/lifecycle/open-round.ts"
import { agentMark, firstNote, frames, ownMark, secondNote } from "../../../reviews/batch/samples.ts"
import { picture } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, textItem } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { saveMark } from "./seed.ts"
import type { RequestFixture } from "./server.ts"

const stageFrames = Effect.fnUntraced(function* (directory: string) {
  const filesystem = yield* FileSystem.FileSystem
  const folder = yield* filesystem.makeTempDirectoryScoped({ directory })
  const files = new Map<string, string>()
  for (const [index, { image }] of frames.entries()) {
    yield* filesystem.writeFile(join(folder, image.path), yield* picture(image.width, index))
    files.set(image.path, image.path)
  }
  return { folder, files }
})

// Intake now reads the batch column when reporting earlier decisions. Store the
// original inputs on schema 9 and keep the real media and task allocation paths.
export const openHistoricalReview = Effect.fnUntraced(function* (
  request: RequestFixture, folder: string, reviewId: string,
) {
  const sql = yield* SqlClient.SqlClient
  const batch = reviewId === "stored-batch"
  const meta: UploadMeta = batch
    ? { ...base, reviewId, kind: "batch", frames, markers: [agentMark] }
    : { ...textItem, reviewId }
  const directory = join(folder, storage.media)
  const { media, publish } = yield* measureUpload(meta, batch ? yield* stageFrames(directory) : undefined)
  if (publish) yield* (yield* FileSystem.FileSystem).rename(publish.staged, join(directory, publish.directory))
  const at = DateTime.formatIso(yield* DateTime.now)
  const content = Schema.encodeSync(Schema.fromJsonString(UploadMeta))(meta)
  const manifest = Schema.encodeSync(RoundMedia)(media)
  yield* sql`INSERT INTO review_round (review_id, n, at, summary) VALUES (${reviewId}, 1, ${at}, '')`
  yield* sql`INSERT INTO review_intake (review_id, n, page, content, media)
    VALUES (${reviewId}, 1, ${base.page}, ${content}, ${manifest})`
  yield* openRound(reviewId, { ...meta, options: [] })
  if (!batch) return
  expect(yield* saveMark(request, reviewId, ownMark)).toMatchObject({ n: 2, frameId: "frame-01" })
  yield* writeFrameResult(reviewId, 1, { id: "frame-01", verdict: "change", note: firstNote })
  yield* writeFrameResult(reviewId, 1, { id: "frame-02", verdict: "change", note: secondNote })
  for (const { id } of frames.slice(2)) yield* writeFrameResult(reviewId, 1, { id, verdict: "ok" })
})

// Inserting the historical decision fires the pre-migration close trigger.
export const closeHistoricalReview = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  const batch = reviewId === "stored-batch"
  const outcome = batch ? "accepted-with-changes" : "rejected"
  const label = batch ? "24 rendben, 2 változtatás kell" : reviewId === "empty-rejection" ? "" : "Egyik sem"
  const note = batch ? [
    "Admin page 1, 1280: " + firstNote,
    "Admin page 1, 1280, 2. jelölés: " + ownMark.note,
    "Admin page 1, 390: " + secondNote,
  ].join("\n") : "Please revisit " + reviewId + "."
  yield* sql.withTransaction(Effect.gen(function* () {
    const id = yield* allocateDecisionId()
    const at = DateTime.formatIso(yield* DateTime.now)
    yield* sql`UPDATE review_round SET outcome = ${outcome}, note = ${note} WHERE review_id = ${reviewId}`
    yield* sql`
      INSERT INTO review_decision (id, review_id, review_title, issue_key, session_id, outcome, option_label, note, at)
      VALUES (${id}, ${reviewId}, ${base.title}, ${base.issueKey}, ${base.sessionId}, ${outcome}, ${label}, ${note}, ${at})
    `
    yield* sql`UPDATE review_lifecycle SET status = 'waiting-agent' WHERE review_id = ${reviewId}`
  }))
})
