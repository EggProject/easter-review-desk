import type { AssignmentRequest } from "@easter-review-desk/contract/http/submissions/requests"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { submissionsFromRows } from "./rows.ts"

export const readSubmission = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  const [record] = submissionsFromRows(yield* sql`
    SELECT id, page_url AS "pageUrl", page_title AS "pageTitle", sent_at AS "sentAt",
           marks, issue_key AS "issueKey", session_id AS "sessionId"
    FROM submission WHERE id = ${id}
  `)
  return record
})

export const listSubmissions = Effect.fnUntraced(function* (
  { sessionId, issueKey }: typeof AssignmentRequest.Type = {},
) {
  const sql = yield* SqlClient.SqlClient
  const bySession = sessionId === undefined ? sql`1 = 1` : sql`session_id = ${sessionId}`
  const byIssue = issueKey === undefined ? sql`1 = 1` : sql`issue_key = ${issueKey}`
  return submissionsFromRows(yield* sql`
    SELECT id, page_url AS "pageUrl", page_title AS "pageTitle", sent_at AS "sentAt",
           marks, issue_key AS "issueKey", session_id AS "sessionId"
    FROM submission WHERE ${bySession} AND ${byIssue} ORDER BY sent_at DESC, id
  `)
})

export const readAllSubmissions = listSubmissions()
