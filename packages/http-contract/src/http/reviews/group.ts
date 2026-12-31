import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import {
  AnnotationRequest,
  BatchResultRequest,
  CommentRequest,
  DecisionRequest,
  EditMarkRequest,
  FrameParams,
  MarkParams,
  ReviewParams,
  SaveMarkRequest,
  UploadRequest,
  WithdrawRequest,
} from "./requests.ts"
import {
  AnnotationResponse,
  CommentResponse,
  DecisionResponse,
  FrameResponse,
  MarkerResponse,
  ReviewNotFoundResponse,
  SnapshotResponse,
  RefusedResponse,
  UploadRefusedResponse,
  UploadResponse,
  WithdrawResponse,
} from "./responses.ts"

export const uploadHeader = Object.freeze({ name: "x-review-desk", value: "1" })
export const reviewsPrefix = "/api/reviews"
export const reviewsRoutes = Object.freeze({
  snapshot: `${reviewsPrefix}/:reviewId`,
  upload: reviewsPrefix,
  decide: `${reviewsPrefix}/:reviewId/decisions`,
  comment: `${reviewsPrefix}/:reviewId/comments`,
  withdraw: `${reviewsPrefix}/:reviewId/withdrawal`,
  saveMark: `${reviewsPrefix}/:reviewId/markers`,
  saveAnnotation: `${reviewsPrefix}/:reviewId/annotation`,
  marker: `${reviewsPrefix}/:reviewId/markers/:markerId`,
  setFrameResult: `${reviewsPrefix}/:reviewId/frames/:frameId`,
  finishBatch: `${reviewsPrefix}/:reviewId/frames/finish`,
} as const)

export const ReviewsGroup = HttpApiGroup.make("reviews")
  .add(
    HttpApiEndpoint.get("snapshot", reviewsRoutes.snapshot, {
      params: ReviewParams,
      success: SnapshotResponse,
      error: ReviewNotFoundResponse,
    }),
    HttpApiEndpoint.post("upload", reviewsRoutes.upload, {
      payload: UploadRequest,
      success: UploadResponse,
      error: [HttpApiError.BadRequestProblem, HttpApiError.NotFound, UploadRefusedResponse],
    }),
    HttpApiEndpoint.post("decide", reviewsRoutes.decide, {
      params: ReviewParams,
      payload: DecisionRequest,
      success: DecisionResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("comment", reviewsRoutes.comment, {
      params: ReviewParams,
      payload: CommentRequest,
      success: CommentResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("withdraw", reviewsRoutes.withdraw, {
      params: ReviewParams,
      payload: WithdrawRequest,
      success: WithdrawResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("saveMark", reviewsRoutes.saveMark, {
      params: ReviewParams,
      payload: SaveMarkRequest,
      success: MarkerResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("saveAnnotation", reviewsRoutes.saveAnnotation, {
      params: ReviewParams,
      payload: AnnotationRequest,
      success: AnnotationResponse,
      error: [HttpApiError.BadRequestProblem, HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.patch("editMark", reviewsRoutes.marker, {
      params: MarkParams,
      payload: EditMarkRequest,
      success: MarkerResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.delete("deleteMark", reviewsRoutes.marker, {
      params: MarkParams,
      success: MarkerResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.patch("setFrameResult", reviewsRoutes.setFrameResult, {
      params: FrameParams,
      payload: BatchResultRequest,
      success: FrameResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("finishBatch", reviewsRoutes.finishBatch, {
      params: ReviewParams,
      success: DecisionResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
  )
