import { Schema } from "effect"
import { Decision } from "../../domain/decision.ts"
import { Comment, ReviewStatus } from "../../domain/review.ts"

const decided = "decided" satisfies ReviewStatus
export const isUndecided = (status: ReviewStatus): status is Exclude<ReviewStatus, typeof decided> => status !== decided
const undecidedStatuses: ReadonlyArray<Exclude<ReviewStatus, typeof decided>> = ReviewStatus.literals.filter(isUndecided)

export const ItemResult = Schema.Union([
  Schema.Struct({ status: Schema.Literal(decided), comments: Schema.Array(Comment), decision: Decision }),
  Schema.Struct({ status: Schema.Literals(undecidedStatuses), comments: Schema.Array(Comment) }),
])
export const WithdrawalResult = Schema.Struct({ status: Schema.Literal("withdrawn") })
export const StopResult = Schema.Struct({ status: Schema.Literal("stopped") })
export const FollowResult = Schema.Union([ItemResult, WithdrawalResult, StopResult])
export const ArrivalResult = Schema.Union([
  Schema.Struct({ reviewId: Schema.String, notified: Schema.Literal(true) }),
  Schema.Struct({ reviewId: Schema.String, notified: Schema.Literal(false), reason: Schema.String }),
])
