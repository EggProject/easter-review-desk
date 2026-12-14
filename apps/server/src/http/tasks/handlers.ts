import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { TasksGroup } from "@easter-review-desk-mcp/contract/http/tasks/group"
import { Effect, Layer } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiError } from "effect/http-api"
import { cancelTask } from "../../tasks/cancel.ts"
import { follow } from "../../tasks/follow.ts"
import { readTask } from "../../tasks/read.ts"
import { deskRoutes } from "../desk-routes.ts"

const tasksApi = HttpApi.make("review-desk").add(TasksGroup)

export const tasksHandlers = HttpApiBuilder.group(tasksApi, "tasks", (group) => group
  .handle("follow", ({ payload }) => follow(payload.reviewId).pipe(Effect.catchTags({
    MissingReview: () => new HttpApiError.NotFound(),
    SqlError: Effect.die,
  })))
  .handle("read", ({ params }) => readTask(params.taskId).pipe(Effect.catchTags({
    MissingTask: () => new HttpApiError.NotFound(),
    SqlError: Effect.die,
  })))
  .handle("cancel", ({ params }) => cancelTask(params.taskId).pipe(Effect.catchTags({
    MissingTask: () => new HttpApiError.NotFound(),
    TaskAlreadyClosed: () => new Refused({ reason: "status" }),
    SqlError: Effect.die,
  }))))

export const tasksRoutes = deskRoutes(tasksApi).pipe(Layer.provide(tasksHandlers))
