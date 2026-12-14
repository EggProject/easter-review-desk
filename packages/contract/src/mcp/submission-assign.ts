import { Schema } from "effect"
export { Acknowledgment as SubmissionAssignResult } from "./tool-result.ts"

export const SubmissionAssignInput = Schema.Struct({
  submission_id: Schema.String,
  session_id: Schema.optionalKey(Schema.String),
  issue: Schema.optionalKey(Schema.String),
}).check(Schema.makeFilter((request) =>
  request.session_id !== undefined || request.issue !== undefined ||
  { path: ["session_id"], issue: "A session or issue is required" },
  { toJsonSchema: () => ({ anyOf: [{ required: ["session_id"] }, { required: ["issue"] }] }) },
))
export type SubmissionAssignInput = typeof SubmissionAssignInput.Type
