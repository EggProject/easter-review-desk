import { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { Schema } from "effect"

const marksJson = Schema.fromJsonString(Submission.fields.marks)
export const encodeMarks = Schema.encodeSync(marksJson)

const decodeRows = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  id: Submission.fields.id,
  pageUrl: Submission.fields.pageUrl,
  pageTitle: Submission.fields.pageTitle,
  sentAt: Submission.fields.sentAt,
  marks: marksJson,
  issueKey: Schema.NullOr(Schema.String),
  sessionId: Schema.NullOr(Schema.String),
})))

export const submissionsFromRows = (rows: unknown): readonly Submission[] =>
  decodeRows(rows).map(({ issueKey, sessionId, ...submission }) => ({
    ...submission,
    ...(issueKey === null ? {} : { issueKey }),
    ...(sessionId === null ? {} : { sessionId }),
  }))
