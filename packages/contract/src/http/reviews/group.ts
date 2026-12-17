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

export const ReviewsGroup = HttpApiGroup.make("reviews")
  .add(
    HttpApiEndpoint.get("snapshot", "/:reviewId", {
      params: ReviewParams,
      success: SnapshotResponse,
      error: ReviewNotFoundResponse,
    }),
    HttpApiEndpoint.post("upload", "/", {
      payload: UploadRequest,
      success: UploadResponse,
      error: [HttpApiError.BadRequestProblem, HttpApiError.NotFound, UploadRefusedResponse],
    }),
    HttpApiEndpoint.post("decide", "/:reviewId/decisions", {
      params: ReviewParams,
      payload: DecisionRequest,
      success: DecisionResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("comment", "/:reviewId/comments", {
      params: ReviewParams,
      payload: CommentRequest,
      success: CommentResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("withdraw", "/:reviewId/withdrawal", {
      params: ReviewParams,
      payload: WithdrawRequest,
      success: WithdrawResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("saveMark", "/:reviewId/markers", {
      params: ReviewParams,
      payload: SaveMarkRequest,
      success: MarkerResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("saveAnnotation", "/:reviewId/annotation", {
      params: ReviewParams,
      payload: AnnotationRequest,
      success: AnnotationResponse,
      error: [HttpApiError.BadRequestProblem, HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.patch("editMark", "/:reviewId/markers/:markerId", {
      params: MarkParams,
      payload: EditMarkRequest,
      success: MarkerResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.delete("deleteMark", "/:reviewId/markers/:markerId", {
      params: MarkParams,
      success: MarkerResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.patch("setFrameResult", "/:reviewId/frames/:frameId", {
      params: FrameParams,
      payload: BatchResultRequest,
      success: FrameResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
    HttpApiEndpoint.post("finishBatch", "/:reviewId/frames/finish", {
      params: ReviewParams,
      success: DecisionResponse,
      error: [HttpApiError.NotFound, RefusedResponse],
    }),
  )
  .prefix("/api/reviews")
