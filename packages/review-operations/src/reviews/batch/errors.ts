import { Schema } from "effect"

export class BatchRefusal extends Schema.TaggedError<BatchRefusal>()("BatchRefusal", {
  reason: Schema.Literals(["kind", "status", "note", "unreviewed"]),
}) {}

export class MissingFrame extends Schema.TaggedError<MissingFrame>()("MissingFrame", {
  frameId: Schema.String,
}) {}
