import { AssignmentRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { readSubmission } from "./read.ts"
import { SubmissionAssignmentRefusal, SubmissionRefusal } from "./refusal.ts"
import { submissionsFromRows } from "./rows.ts"

const decodeAssignment = Schema.decodeUnknownEffect(AssignmentRequest)

export const assignSubmission = Effect.fnUntraced(function* (
  id: string, input: typeof AssignmentRequest.Type,
) {
  const { issueKey, sessionId } = yield* decodeAssignment(input).pipe(Effect.mapError(() =>
    new SubmissionRefusal({ reason: "empty-assignment-target", message: "A session or issue is required." })))
  const sql = yield* SqlClient.SqlClient
  const [saved] = submissionsFromRows(yield* sql`
    UPDATE submission SET issue_key = ${issueKey ?? null}, session_id = ${sessionId ?? null}
    WHERE id = ${id} AND issue_key IS NULL AND session_id IS NULL
    RETURNING id, page_url AS pageUrl, page_title AS pageTitle, sent_at AS sentAt,
              marks, issue_key AS issueKey, session_id AS sessionId
  `.pipe(Effect.orDie))
  if (saved !== undefined) return saved
  if ((yield* readSubmission(id).pipe(Effect.orDie)) === undefined) {
    return yield* new SubmissionAssignmentRefusal({ reason: "not-found", message: "Submission not found." })
  }
  return yield* new SubmissionAssignmentRefusal({ reason: "already-assigned", message: "The submission is already assigned." })
})
