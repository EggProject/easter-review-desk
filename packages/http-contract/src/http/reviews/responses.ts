import { Schema, Tuple } from "effect"
import { HttpApiSchema } from "effect/http-api"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Comment, Review } from "@easter-review-desk/domain-schemas/review"

export const SnapshotResponse = Review.mapMembers(Tuple.map(Schema.fieldsAssign({
  decision: Schema.optional(Decision),
})))
export type SnapshotResponse = typeof SnapshotResponse.Type

export class ReviewNotFound extends Schema.TaggedError<ReviewNotFound>()("ReviewNotFound", {
  reason: Schema.Literal("missing-review"),
  reviewId: Schema.String,
}) {}

export const ReviewNotFoundResponse = ReviewNotFound.pipe(HttpApiSchema.status(404))

export const UploadResponse = Schema.Struct({
  reviewId: Schema.String,
  round: Schema.Number,
  summary: Schema.optional(Schema.String),
  warnings: Schema.Array(Schema.String),
  earlierDecisions: Schema.Array(Decision),
})
export type UploadResponse = typeof UploadResponse.Type

export class UploadRefused extends Schema.TaggedError<UploadRefused>()("UploadRefused", {
  reason: Schema.Literals(["zip", "archive", "missing"]),
  message: Schema.String,
}) {}

export const UploadRefusedResponse = UploadRefused.pipe(HttpApiSchema.status(422))

export const DecisionResponse = Decision
export type DecisionResponse = typeof DecisionResponse.Type

export const CommentResponse = Comment
export type CommentResponse = typeof CommentResponse.Type

export const WithdrawResponse = Schema.Struct({
  reviewId: Schema.String,
  status: Schema.Literal("superseded"),
  reason: Schema.String,
})
export type WithdrawResponse = typeof WithdrawResponse.Type

export class Refused extends Schema.TaggedError<Refused>()("Refused", {
  reason: Schema.Literals(["kind", "option", "note", "status", "reason", "author", "unreviewed", "round", "number"]),
}) {}

export const RefusedResponse = Refused.pipe(HttpApiSchema.status(409))
export type RefusedResponse = typeof RefusedResponse.Type

export const MarkerResponse = Marker
export type MarkerResponse = typeof MarkerResponse.Type

export const AnnotationResponse = Schema.Struct({
  marks: Schema.Array(MarkerResponse),
  comment: Schema.optionalKey(CommentResponse),
})
export type AnnotationResponse = typeof AnnotationResponse.Type

export const FrameResponse = Frame
export type FrameResponse = typeof FrameResponse.Type
