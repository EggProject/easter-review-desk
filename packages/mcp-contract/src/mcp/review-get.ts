import { Schema, Struct } from "effect"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import { ReviewStatus } from "@easter-review-desk/domain-schemas/review"
import { ReviewList } from "@easter-review-desk/domain-schemas/review-list"
import { DecisionMark } from "./markers.ts"
import { callToolResult } from "./tool-result.ts"

export const ReviewGetInput = Schema.Struct({ review_id: Schema.optionalKey(Schema.String) })
export type ReviewGetInput = typeof ReviewGetInput.Type

const ItemStatus = Schema.Struct({
  status: Schema.Literals(ReviewStatus.literals.filter((status) => status !== "decided")),
  comments: Schema.Array(Schema.String),
})
const FrameResult = Schema.Struct({
  ...Struct.pick(Frame.fields, ["id", "page"]),
  verdict: Schema.required(Frame.fields.verdict),
  note: Schema.optionalKey(Schema.required(Frame.fields.note)),
})
const decision = {
  decisionId: Decision.fields.id,
  outcome: Decision.fields.outcome,
  optionId: Schema.optionalKey(Schema.required(Decision.fields.optionId)),
  note: Decision.fields.note,
  markers: Schema.Array(DecisionMark),
}
const ItemDecision = Schema.Struct(decision).check(Schema.makeFilter((result) =>
  !result.markers.some((mark) => "frameId" in mark) ||
  { path: ["frames"], issue: "A batch decision requires per-frame dispositions" },
))
const BatchDecision = Schema.Struct({ ...decision, frames: Schema.Array(FrameResult) })

export const ReviewItem = Schema.Union([ItemStatus, ItemDecision, BatchDecision])
export type ReviewItem = typeof ReviewItem.Type

export const ReviewGetResult = callToolResult(Schema.Union([ReviewList, ReviewItem]))
export type ReviewGetResult = typeof ReviewGetResult.Type
