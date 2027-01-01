import { ReviewWrites } from "../services.ts"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { Effect, Layer } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { type CommittedEvent } from "@easter-review-desk/event-delivery/live"
import { publishAfterCommit } from "@easter-review-desk/event-delivery/event-delivery"
import { readReview } from "@easter-review-desk/review-operations/review-operations"
import { finishBatchHandler, setFrameResultHandler } from "./batch/handlers.ts"
import { prepareUpload } from "./intake/upload.ts"
import { commentHandler } from "./lifecycle/comment.ts"
import { decideHandler } from "./lifecycle/decide.ts"
import { withdrawHandler } from "./lifecycle/withdraw.ts"
import { saveAnnotationHandler } from "./marks/annotation.ts"
import { deleteMarkHandler } from "./marks/delete.ts"
import { editMarkHandler } from "./marks/edit.ts"
import { saveMarkHandler } from "./marks/save.ts"
import { reviewSnapshotHandler } from "./queries/review.ts"

const reviewEvent = (reviewId: string) => readReview(reviewId).pipe(
  Effect.orDie,
  Effect.map((review): CommittedEvent => ({ kind: "review", review })),
)

const publishDecision = (decision: Extract<CommittedEvent, { kind: "decision" }>["decision"]) =>
  Effect.succeed<CommittedEvent>({ kind: "decision", decision })

const savedRecord = <A, E, R>(write: Effect.Effect<A | HttpServerResponse.HttpServerResponse, E, R>) =>
  write.pipe(Effect.flatMap((saved) => HttpServerResponse.isHttpServerResponse(saved)
    ? Effect.die(new Error("Expected a saved record from the write handler"))
    : Effect.succeed(saved)))

const api = HttpApi.make("review-desk").add(ReviewsGroup)

export const reviewHandlers = HttpApiBuilder.group(api, "reviews", (group) => Effect.gen(function* () {
  const { run } = yield* ReviewWrites
  const commit = <A, E, R, R2>(reviewId: string | undefined, write: Effect.Effect<A, E, R>,
    event: (saved: A) => Effect.Effect<CommittedEvent, never, R2>) =>
    run(reviewId, publishAfterCommit(write, event))
  return group
    .handle("snapshot", reviewSnapshotHandler)
    .handleRaw("upload", (input) => Effect.gen(function* () {
      const arrival = yield* Arrival
      const { reviewId, prepare } = yield* prepareUpload(input)
      return yield* run(reviewId, Effect.flatMap(prepare, (write) => publishAfterCommit(write, (saved) =>
        reviewEvent(saved.reviewId).pipe(Effect.tap(() => arrival.start(saved.reviewId))))))
    }).pipe(Effect.scoped))
    .handle("decide", (input) => commit(input.params.reviewId, savedRecord(decideHandler(input)), publishDecision))
    .handle("comment", (input) => commit(input.params.reviewId, savedRecord(commentHandler(input)), (comment) =>
      Effect.succeed({ kind: "comment", reviewId: input.params.reviewId, comment })))
    .handle("withdraw", (input) => commit(input.params.reviewId, withdrawHandler(input), () => reviewEvent(input.params.reviewId)))
    .handle("saveMark", (input) => commit(input.params.reviewId, savedRecord(saveMarkHandler(input)), (mark) =>
      Effect.succeed({ kind: "mark", reviewId: input.params.reviewId, mark })))
    .handleRaw("saveAnnotation", (input) =>
      commit(input.params.reviewId, saveAnnotationHandler(input), () => reviewEvent(input.params.reviewId)))
    .handle("editMark", (input) => commit(input.params.reviewId, savedRecord(editMarkHandler(input)), (mark) =>
      Effect.succeed({ kind: "mark", reviewId: input.params.reviewId, mark })))
    .handle("deleteMark", (input) => commit(input.params.reviewId, deleteMarkHandler(input), () => reviewEvent(input.params.reviewId)))
    .handle("setFrameResult", (input) =>
      commit(input.params.reviewId, setFrameResultHandler(input), () => reviewEvent(input.params.reviewId)))
    .handle("finishBatch", (input) => commit(input.params.reviewId, savedRecord(finishBatchHandler(input)), publishDecision))
}))

export const postCommitHandlers = reviewHandlers.pipe(Layer.provide(ReviewWrites.layer))
