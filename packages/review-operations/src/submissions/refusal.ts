import { Data } from "effect"

export class SubmissionRefusal extends Data.TaggedError("SubmissionRefusal")<{
  readonly reason: "missing-or-invalid-screenshot" | "empty-assignment-target"
  readonly message: string
}> {}

export class SubmissionNotFound extends Data.TaggedError("SubmissionNotFound")<{
  readonly id: string
}> {}

export class SubmissionTargetDenied extends Data.TaggedError("SubmissionTargetDenied") {}
