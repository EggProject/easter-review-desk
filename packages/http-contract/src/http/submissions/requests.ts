import { Schema, Struct } from "effect"
import { Submission } from "@easter-review-desk/domain-schemas/submission"

export const SubmitRequest = Schema.Struct(Struct.omit(Submission.fields, ["id", "sentAt"])).check(
  Schema.makeFilter((submission) => submission.marks.length > 0 || { path: ["marks"], issue: "A screenshot is required" }),
)
export const AssignmentRequest = Schema.Struct({ sessionId: Schema.optional(Schema.NonEmptyString), issueKey: Schema.optional(Schema.NonEmptyString) }).check(
  Schema.makeFilter((assignment) => assignment.sessionId !== undefined || assignment.issueKey !== undefined || { path: ["sessionId"], issue: "A session or issue is required" }),
)
export const SubmissionParams = Schema.Struct({ submissionId: Schema.NonEmptyString })
