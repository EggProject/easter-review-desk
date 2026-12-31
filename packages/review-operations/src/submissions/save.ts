import { randomUUID } from "node:crypto"
import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import type { SubmitRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { DateTime, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { checkTargets } from "@easter-review-desk/submission-access/targets"
import { readSharedTargets } from "../queries/shared-targets.ts"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { stagePictures } from "./media.ts"
import { SubmissionRefusal, SubmissionTargetDenied } from "./refusal.ts"
import { encodeMarks } from "./rows.ts"

// Decodes and stages the pictures. Only the returned write changes the store.
export const prepareSubmission = Effect.fnUntraced(function* (
  folder: string, { marks, ...input }: typeof SubmitRequest.Type, principal: "desk" | "extension",
) {
  if (checkTargets(input, "desk") === "invalid") {
    return yield* new SubmissionRefusal({ reason: "empty-assignment-target", message: "Assignment targets must be non-empty." })
  }
  const sql = yield* SqlClient.SqlClient
  const finalizer = yield* MediaFinalizer
  const id = randomUUID()
  const pictures = yield* stagePictures(folder, id, marks)
  const sentAt = DateTime.formatIso(yield* DateTime.now)
  const saved: Submission = { ...input, id, sentAt, marks: pictures.marks }
  return sql.withTransaction(Effect.gen(function* () {
    if (principal === "extension" && (input.sessionId !== undefined || input.issueKey !== undefined)) {
      // Lock in intake order and keep all target sources stable until commit.
      yield* sql`LOCK TABLE review_intake, review_lifecycle, submission IN SHARE ROW EXCLUSIVE MODE`
      if (checkTargets(input, yield* readSharedTargets) !== "allowed") return yield* new SubmissionTargetDenied()
    }
    yield* sql`
      INSERT INTO submission (id, page_url, page_title, sent_at, marks, issue_key, session_id)
      VALUES (${id}, ${saved.pageUrl}, ${saved.pageTitle}, ${sentAt}, ${encodeMarks(saved.marks)},
              ${saved.issueKey ?? null}, ${saved.sessionId ?? null})
    `
    // Keep every picture in one rename and let the database commit only after it succeeds.
    yield* finalizer.finalize(pictures.staged, pictures.destination)
    return saved
  })).pipe(Effect.catchTags({ SqlError: Effect.die, PlatformError: Effect.die }))
})
