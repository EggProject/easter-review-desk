import { Data } from "effect"

export class SubmissionRefusal extends Data.TaggedError("SubmissionRefusal")<{
  readonly reason: "missing-or-invalid-screenshot" | "empty-assignment-target"
  readonly message: string
}> {}

export class SubmissionAssignmentRefusal extends Data.TaggedError("SubmissionAssignmentRefusal")<{
  readonly reason: "not-found" | "already-assigned"
  readonly message: string
}> {}
