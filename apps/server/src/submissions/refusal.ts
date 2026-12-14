import { Schema } from "effect"

export class SubmissionRefusal extends Schema.TaggedError<SubmissionRefusal>()("SubmissionRefusal", {
  status: Schema.Literals([400, 404, 409]),
  message: Schema.String,
}) {}
