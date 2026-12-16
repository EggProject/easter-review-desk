import { Schema } from "effect"

export const ArrivalOutcome = Schema.Union([
  Schema.Struct({ reviewId: Schema.String, notified: Schema.Literal(true), status: Schema.Literal("granted") }),
  Schema.Struct({
    reviewId: Schema.String,
    notified: Schema.Literal(false),
    status: Schema.Literals(["denied", "not-requested", "insecure-or-unsupported", "disconnected", "unavailable"]),
    reason: Schema.String,
  }),
])
export type ArrivalOutcome = typeof ArrivalOutcome.Type
