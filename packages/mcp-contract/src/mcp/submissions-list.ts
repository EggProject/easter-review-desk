import { Schema, Struct } from "effect"
import { MarkPicture } from "@easter-review-desk/domain-schemas/mark"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { callToolResult } from "./tool-result.ts"
import { Timestamp } from "./wire-values.ts"

export const SubmissionsListInput = Schema.Struct({
  session_id: Schema.optionalKey(Schema.String),
  issue: Schema.optionalKey(Schema.String),
})
export type SubmissionsListInput = typeof SubmissionsListInput.Type

const mark = Schema.Struct({
  ...Struct.pick(Submission.fields.marks.value.fields, ["note", "color"]),
  picture: Schema.Struct({ src: MarkPicture.fields.src }),
})
const row = Schema.Struct({
  ...Struct.pick(Submission.fields, ["id", "pageUrl", "pageTitle"]),
  sentAt: Timestamp,
  marks: Schema.Array(mark),
  sessionId: Schema.optionalKey(Schema.required(Submission.fields.sessionId)),
  issueKey: Schema.optionalKey(Schema.required(Submission.fields.issueKey)),
})
export const SubmissionsListResult = callToolResult(Schema.Struct({ submissions: Schema.Array(row) }))
export type SubmissionsListResult = typeof SubmissionsListResult.Type
