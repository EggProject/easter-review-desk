import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { Effect } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { Arrival } from "../../events/arrival.ts"
import { type CommittedEvent, LiveEvents } from "../../events/live.ts"
import { readReview } from "../../queries/review.ts"
import { IntakeDelivery } from "../../reviews/intake/delivery.ts"
import { finishBatchHandler, setFrameResultHandler } from "../batch/handlers.ts"
import { uploadHandler } from "../intake/upload.ts"
import { commentHandler } from "../lifecycle/comment.ts"
import { decideHandler } from "../lifecycle/decide.ts"
import { withdrawHandler } from "../lifecycle/withdraw.ts"
import { saveAnnotationHandler } from "../marks/annotation.ts"
import { deleteMarkHandler } from "../marks/delete.ts"
import { editMarkHandler } from "../marks/edit.ts"
import { saveMarkHandler } from "../marks/save.ts"
import { reviewSnapshotHandler } from "../queries/review.ts"

export const publishAfterCommit = <A, E, R, R2>(
  write: Effect.Effect<A, E, R>,
  event: (saved: A) => Effect.Effect<CommittedEvent, never, R2>,
) => Effect.flatMap(LiveEvents, ({ commit }) => commit(write, event))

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

export const postCommitHandlers = HttpApiBuilder.group(api, "reviews", (group) => group
  .handle("snapshot", reviewSnapshotHandler)
  .handle("upload", (input) => Effect.gen(function* () {
    const delivery = yield* IntakeDelivery
    const arrival = yield* Arrival
    // Delivery can wait for the window to see the new review, so publish before invoking it.
    const save = uploadHandler(input).pipe(Effect.provideService(IntakeDelivery, {
      deliver: () => Effect.succeed("window"),
    }))
    const saved = yield* publishAfterCommit(savedRecord(save), ({ reviewId }) =>
      reviewEvent(reviewId).pipe(Effect.tap(() => arrival.start(reviewId))))
    return { ...saved, delivery: yield* delivery.deliver(saved.reviewId) }
  }))
  .handle("decide", (input) => publishAfterCommit(savedRecord(decideHandler(input)), publishDecision))
  .handle("comment", (input) => publishAfterCommit(savedRecord(commentHandler(input)), (comment) =>
    Effect.succeed({ kind: "comment", reviewId: input.params.reviewId, comment })))
  .handle("withdraw", (input) => publishAfterCommit(withdrawHandler(input), () => reviewEvent(input.params.reviewId)))
  .handle("saveMark", (input) => publishAfterCommit(savedRecord(saveMarkHandler(input)), (mark) =>
    Effect.succeed({ kind: "mark", reviewId: input.params.reviewId, mark })))
  .handleRaw("saveAnnotation", (input) =>
    publishAfterCommit(saveAnnotationHandler(input), () => reviewEvent(input.params.reviewId)))
  .handle("editMark", (input) => publishAfterCommit(savedRecord(editMarkHandler(input)), (mark) =>
    Effect.succeed({ kind: "mark", reviewId: input.params.reviewId, mark })))
  .handle("deleteMark", (input) => publishAfterCommit(deleteMarkHandler(input), () => reviewEvent(input.params.reviewId)))
  .handle("setFrameResult", (input) =>
    publishAfterCommit(setFrameResultHandler(input), () => reviewEvent(input.params.reviewId)))
  .handle("finishBatch", (input) => publishAfterCommit(savedRecord(finishBatchHandler(input)), publishDecision)))
