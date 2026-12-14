import { Schema } from "effect"
import { HttpApiSchema } from "effect/http-api"
import { Decision } from "../../domain/decision.ts"
import { Frame } from "../../domain/media.ts"
import { Marker } from "../../domain/mark.ts"
import { Comment, Review } from "../../domain/review.ts"

export const SnapshotResponse = Review
export type SnapshotResponse = typeof SnapshotResponse.Type

export const UploadResponse = Schema.Struct({
  reviewId: Schema.String,
  round: Schema.Number,
  summary: Schema.optional(Schema.String),
  warnings: Schema.Array(Schema.String),
  earlierDecisions: Schema.Array(Decision),
  delivery: Schema.Literals(["window", "notification"]),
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
  reason: Schema.Literals(["kind", "option", "note", "status", "reason", "author"]),
}) {}

export const RefusedResponse = Refused.pipe(HttpApiSchema.status(409))
export type RefusedResponse = typeof RefusedResponse.Type

export const MarkerResponse = Schema.Struct({ ...Marker.fields, htmlPage: Schema.optional(Schema.NonEmptyString) })
export type MarkerResponse = typeof MarkerResponse.Type

export const FrameResponse = Frame
export type FrameResponse = typeof FrameResponse.Type
