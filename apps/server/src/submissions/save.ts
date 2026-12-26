import { randomUUID } from "node:crypto"
import type { Submission } from "@easter-review-desk/contract/domain/submission"
import type { SubmitRequest } from "@easter-review-desk/contract/http/submissions/requests"
import { DateTime, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { MediaFinalizer } from "../storage/media.ts"
import { stagePictures } from "./media.ts"
import { SubmissionRefusal } from "./refusal.ts"
import { encodeMarks } from "./rows.ts"

// Decodes and stages the pictures. Only the returned write changes the store.
export const prepareSubmission = Effect.fnUntraced(function* (
  folder: string, { marks, ...input }: typeof SubmitRequest.Type,
) {
  if (input.issueKey === "" || input.sessionId === "") {
    return yield* new SubmissionRefusal({ reason: "empty-assignment-target", message: "Assignment targets must be non-empty." })
  }
  const sql = yield* SqlClient.SqlClient
  const finalizer = yield* MediaFinalizer
  const id = randomUUID()
  const pictures = yield* stagePictures(folder, id, marks)
  const sentAt = DateTime.formatIso(yield* DateTime.now)
  const saved: Submission = { ...input, id, sentAt, marks: pictures.marks }
  return sql.withTransaction(Effect.gen(function* () {
    yield* sql`
      INSERT INTO submission (id, page_url, page_title, sent_at, marks, issue_key, session_id)
      VALUES (${id}, ${saved.pageUrl}, ${saved.pageTitle}, ${sentAt}, ${encodeMarks(saved.marks)},
              ${saved.issueKey ?? null}, ${saved.sessionId ?? null})
    `
    // Keep every picture in one rename and let the database commit only after it succeeds.
    yield* finalizer.finalize(pictures.staged, pictures.destination)
    return saved
  })).pipe(Effect.orDie)
})
