import { AssignmentRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { writeTransaction } from "../write-transaction.ts"
import { SubmissionNotFound, SubmissionRefusal } from "./refusal.ts"
import { submissionsFromRows } from "./rows.ts"

const decodeAssignment = Schema.decodeUnknownEffect(AssignmentRequest)

export const assignSubmission = Effect.fnUntraced(function* (
  id: string, input: typeof AssignmentRequest.Type,
) {
  const refusal = () => new SubmissionRefusal({ reason: "empty-assignment-target", message: "A session or issue is required." })
  const { issueKey, sessionId } = yield* decodeAssignment(input).pipe(Effect.mapError(refusal))
  const sql = yield* SqlClient.SqlClient
  return yield* writeTransaction(sql, Effect.gen(function* () {
    const [saved] = submissionsFromRows(yield* sql`
      UPDATE submission SET issue_key = ${issueKey ?? null}, session_id = ${sessionId ?? null}
      WHERE id = ${id}
      RETURNING id, page_url AS "pageUrl", page_title AS "pageTitle", sent_at AS "sentAt",
                marks, issue_key AS "issueKey", session_id AS "sessionId"
    `.pipe(Effect.orDie))
    return saved ?? (yield* new SubmissionNotFound({ id }))
  })).pipe(Effect.catchTags({ SqlError: Effect.die }))
})
