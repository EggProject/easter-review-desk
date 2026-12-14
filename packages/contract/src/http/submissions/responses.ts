import { Schema } from "effect"
import { HttpApiSchema } from "effect/http-api"

export class SubmissionInputRefused extends Schema.TaggedError<SubmissionInputRefused>()("SubmissionInputRefused", {
  reason: Schema.Literals(["missing-or-invalid-screenshot", "empty-assignment-target"]),
  message: Schema.String,
}) {}

export const SubmissionInputRefusedResponse = SubmissionInputRefused.pipe(HttpApiSchema.status(400))

export class SubmissionAssignmentRefused extends Schema.TaggedError<SubmissionAssignmentRefused>()("SubmissionAssignmentRefused", {
  reason: Schema.Literal("already-assigned"),
  message: Schema.String,
}) {}

export const SubmissionAssignmentRefusedResponse = SubmissionAssignmentRefused.pipe(HttpApiSchema.status(409))
