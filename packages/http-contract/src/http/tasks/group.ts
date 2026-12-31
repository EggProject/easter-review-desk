import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import { RefusedResponse } from "../reviews/responses.ts"
import { ClosedTask, FollowRequest, FollowResponse, Task, TaskParams } from "./tasks.ts"

export const tasksPrefix = "/api/tasks"
export const tasksRoutes = Object.freeze({
  follow: tasksPrefix,
  read: `${tasksPrefix}/:taskId`,
  cancel: `${tasksPrefix}/:taskId/cancel`,
} as const)

export const TasksGroup = HttpApiGroup.make("tasks").add(
  HttpApiEndpoint.post("follow", tasksRoutes.follow, { payload: FollowRequest, success: FollowResponse, error: HttpApiError.NotFound }),
  HttpApiEndpoint.get("read", tasksRoutes.read, { params: TaskParams, success: Task, error: HttpApiError.NotFound }),
  HttpApiEndpoint.post("cancel", tasksRoutes.cancel, {
    params: TaskParams, success: ClosedTask, error: [HttpApiError.NotFound, RefusedResponse],
  }),
)
