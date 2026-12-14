import { Schema } from "effect"
import { Decision } from "../../domain/decision.ts"
import { Comment } from "../../domain/review.ts"

export const ItemResult = Schema.Union([
  Schema.Struct({ status: Schema.Literal("decided"), comments: Schema.Array(Comment), decision: Decision }),
  Schema.Struct({ status: Schema.Literals(["waiting-user", "waiting-agent", "superseded"]), comments: Schema.Array(Comment) }),
])
export const WithdrawalResult = Schema.Struct({ status: Schema.Literal("withdrawn") })
export const StopResult = Schema.Struct({ status: Schema.Literal("stopped") })
export const FollowResult = Schema.Union([ItemResult, WithdrawalResult, StopResult])
export const ArrivalResult = Schema.Union([
  Schema.Struct({ reviewId: Schema.String, notified: Schema.Literal(true) }),
  Schema.Struct({ reviewId: Schema.String, notified: Schema.Literal(false), reason: Schema.String }),
])
