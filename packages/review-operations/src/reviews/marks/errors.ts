import { Schema } from "effect"

export class MissingMark extends Schema.TaggedError<MissingMark>()("MissingMark", {
  markerId: Schema.String,
}) {}

export class MarkRefusal extends Schema.TaggedError<MarkRefusal>()("MarkRefusal", {
  reason: Schema.Literals(["kind", "note", "status", "author", "round", "number"]),
}) {}
