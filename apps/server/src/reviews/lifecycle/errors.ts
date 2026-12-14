import { Schema } from "effect"

export class MissingReview extends Schema.TaggedError<MissingReview>()("MissingReview", {
  reviewId: Schema.String,
}) {}

export class LifecycleRefusal extends Schema.TaggedError<LifecycleRefusal>()("LifecycleRefusal", {
  reason: Schema.Literals(["kind", "option", "note", "status", "reason"]),
}) {}
