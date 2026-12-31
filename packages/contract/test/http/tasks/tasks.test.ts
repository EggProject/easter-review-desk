import { it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiTest } from "effect/http-api"
import { expect } from "vitest"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { ArrivalResult, FollowResult } from "@easter-review-desk/http-contract/tasks/results"
import { ClosedTask, FollowResponse, Task, WorkingTask } from "@easter-review-desk/http-contract/tasks/tasks"
import { TasksGroup } from "@easter-review-desk/http-contract/tasks/group"
import samples from "./samples.json"

it.effect("preserves an immediate comment and the result of an older task", () => Effect.sync(() => {
  const result = samples.immediate
  const immediate = Schema.decodeUnknownSync(FollowResponse)(result)
  expect(Schema.encodeSync(FollowResponse)(immediate)).toStrictEqual(result)
  const old = samples.commentClosed
  const newer = samples.secondWorking
  const closed = Schema.decodeUnknownSync(Task)(old)
  expect(Schema.encodeSync(Task)(closed)).toStrictEqual(old)
  if (closed.status !== "completed") throw new Error("Expected a completed task")
  expect(closed.result).toStrictEqual(immediate)
  expect(Schema.encodeSync(Task)(Schema.decodeUnknownSync(Task)(newer))).toStrictEqual(newer)
  expect(old.taskId).not.toBe(newer.taskId)
}))

it.effect("reads separate follow IDs and cancels the replacement by ID over typed HTTP", () => {
  const api = HttpApi.make("review-desk").add(TasksGroup)
  const handlers = HttpApiBuilder.group(api, "tasks", (group) => group
    .handle("follow", () => Effect.succeed(Schema.decodeUnknownSync(FollowResponse)(samples.immediate)))
    .handle("read", ({ params }) => Effect.succeed(Schema.decodeUnknownSync(Task)(params.taskId === "task-1" ? samples.commentClosed : samples.secondWorking)))
    .handle("cancel", ({ params }) => {
      expect(params).toStrictEqual(samples.cancelParams)
      return Effect.succeed(Schema.decodeUnknownSync(ClosedTask)(samples.stopped))
    }))
  return Effect.gen(function*() {
    const client = yield* HttpApiTest.groups(api, ["tasks"])
    expect(yield* client.tasks.follow({ payload: { reviewId: "r-round" } })).toStrictEqual(samples.immediate)
    expect(yield* client.tasks.read({ params: { taskId: "task-1" } })).toStrictEqual(samples.commentClosed)
    expect(yield* client.tasks.read({ params: { taskId: "task-2" } })).toStrictEqual(samples.secondWorking)
    expect(yield* client.tasks.cancel({ params: samples.cancelParams })).toStrictEqual(samples.stopped)
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})

it.effect("preserves working task timing", () => Effect.sync(() => {
  const task = Schema.decodeUnknownSync(WorkingTask)(samples.working)
  expect(Schema.encodeSync(WorkingTask)(task)).toStrictEqual(samples.working)
  expect(task.lastUpdatedAt).toBe(task.createdAt)
  expect(task.pollInterval).toBe(30000)
  expect(task.expiresAt).toBeNull()
}))

it.effect("requires a string task update time in every task state", () => Effect.sync(() => {
  const decode = Schema.decodeUnknownSync(Task)
  for (const task of [samples.working, samples.firstClosed, samples.stopped]) {
    for (const lastUpdatedAt of [undefined, null, 0]) {
      expect(() => decode({ ...task, lastUpdatedAt })).toThrow(/lastUpdatedAt/)
    }
  }
}))

it.effect("keeps decision, comment, withdrawal and stop results separate", () => Effect.sync(() => {
  const results = [
    { status: "decided", comments: [samples.comment], decision: samples.decision },
    { status: "waiting-agent", comments: [samples.comment] },
    { status: "withdrawn" },
    { status: "stopped" },
  ]
  for (const result of results) expect(Schema.encodeSync(FollowResult)(Schema.decodeUnknownSync(FollowResult)(result))).toStrictEqual(result)
}))

it.effect("records notification outcomes for the same arrival", () => Effect.sync(() => {
  for (const result of [samples.arrivalConfirmed, samples.arrivalUnavailable]) expect(Schema.encodeSync(ArrivalResult)(Schema.decodeUnknownSync(ArrivalResult)(result))).toStrictEqual(result)
  expect(samples.arrivalConfirmed.reviewId).toBe(samples.arrivalUnavailable.reviewId)
}))

it.effect("keeps the first task result after the replacement round finishes", () => Effect.sync(() => {
  const first = Schema.decodeUnknownSync(WorkingTask)(samples.working)
  expect(first.status).toBe("working")
  const firstReview = Schema.decodeUnknownSync(Review)(samples.firstReview)
  expect(Schema.encodeSync(Review)(firstReview)).toStrictEqual(samples.firstReview)
  expect(firstReview.id).toBe("r-round")
  expect(firstReview.rounds.map((round) => round.n)).toStrictEqual([1])
  const upload = Schema.decodeUnknownSync(UploadResponse)(samples.upload)
  const review = Schema.decodeUnknownSync(Review)(samples.review)
  expect(Schema.encodeSync(UploadResponse)(upload)).toStrictEqual(samples.upload)
  expect(Schema.encodeSync(Review)(review)).toStrictEqual(samples.review)
  expect(upload.reviewId).toBe(review.id)
  expect(upload.round).toBe(2)
  expect(review.rounds[1]?.n).toBe(2)
  const waiting = Schema.decodeUnknownSync(FollowResult)(samples.waiting)
  expect(Schema.encodeSync(FollowResult)(waiting)).toStrictEqual(samples.waiting)
  const closed = samples.firstClosed
  const read = Schema.decodeUnknownSync(Task)(closed)
  expect(read.status).toBe("completed")
  if (read.status !== "completed") throw new Error("Expected a completed task")
  expect(read.result).toStrictEqual(waiting)
  expect(read.result).toStrictEqual({ status: "waiting-user", comments: [] })
  const next = samples.secondWorking
  expect(Schema.decodeUnknownSync(Task)(next).status).toBe("working")
  expect(next.taskId).not.toBe(first.taskId)
  const accepted = samples.secondClosed
  expect(Schema.encodeSync(Task)(Schema.decodeUnknownSync(Task)(accepted))).toStrictEqual(accepted)
  const reread = Schema.decodeUnknownSync(Task)(closed)
  expect(Schema.encodeSync(Task)(reread)).toStrictEqual(closed)
  if (reread.status !== "completed") throw new Error("Expected a completed task")
  expect(reread.result).toStrictEqual({ status: "waiting-user", comments: [] })
  const stopped = samples.stopped
  expect(Schema.encodeSync(Task)(Schema.decodeUnknownSync(Task)(stopped))).toStrictEqual(stopped)
}))
