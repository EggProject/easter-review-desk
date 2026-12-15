import type { AssignmentRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { submissionsFromRows } from "./rows.ts"

export const readSubmission = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  const [record] = submissionsFromRows(yield* sql`
    SELECT id, page_url AS pageUrl, page_title AS pageTitle, sent_at AS sentAt,
           marks, issue_key AS issueKey, session_id AS sessionId
    FROM submission WHERE id = ${id}
  `)
  return record
})

export const listSubmissions = Effect.fnUntraced(function* (
  { sessionId, issueKey }: typeof AssignmentRequest.Type = {},
) {
  const sql = yield* SqlClient.SqlClient
  const bySession = sessionId === undefined ? sql`1` : sql`session_id = ${sessionId}`
  const byIssue = issueKey === undefined ? sql`1` : sql`issue_key = ${issueKey}`
  const filter = sessionId === undefined && issueKey === undefined
    ? sql`session_id IS NULL AND issue_key IS NULL`
    : sql`${bySession} AND ${byIssue}`
  return submissionsFromRows(yield* sql`
    SELECT id, page_url AS pageUrl, page_title AS pageTitle, sent_at AS sentAt,
           marks, issue_key AS issueKey, session_id AS sessionId
    FROM submission WHERE ${filter} ORDER BY sent_at DESC, id
  `)
})

export const readAllSubmissions = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return submissionsFromRows(yield* sql`
    SELECT id, page_url AS pageUrl, page_title AS pageTitle, sent_at AS sentAt,
           marks, issue_key AS issueKey, session_id AS sessionId
    FROM submission ORDER BY sent_at DESC, id
  `)
})
