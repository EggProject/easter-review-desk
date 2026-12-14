import { Schema } from "effect"
import { Decision } from "../../domain/decision.ts"
import { Frame } from "../../domain/media.ts"
import { Marker } from "../../domain/mark.ts"
import { Comment, Review } from "../../domain/review.ts"

export const SnapshotResponse = Review
export type SnapshotResponse = typeof SnapshotResponse.Type

export const UploadResponse = Schema.Struct({
  reviewId: Schema.String,
  round: Schema.Number,
  warnings: Schema.Array(Schema.String),
  earlierDecisions: Schema.Array(Decision),
  delivery: Schema.Literals(["window", "notification"]),
})
export type UploadResponse = typeof UploadResponse.Type

export const DecisionResponse = Decision
export type DecisionResponse = typeof DecisionResponse.Type

export const CommentResponse = Comment
export type CommentResponse = typeof CommentResponse.Type

export const MarkerResponse = Marker
export type MarkerResponse = typeof MarkerResponse.Type

export const FrameResponse = Frame
export type FrameResponse = typeof FrameResponse.Type
