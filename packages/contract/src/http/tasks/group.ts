import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import { RefusedResponse } from "../reviews/responses.ts"
import { ClosedTask, FollowRequest, FollowResponse, Task, TaskParams } from "./tasks.ts"

export const TasksGroup = HttpApiGroup.make("tasks").add(
  HttpApiEndpoint.post("follow", "/", { payload: FollowRequest, success: FollowResponse, error: HttpApiError.NotFound }),
  HttpApiEndpoint.get("read", "/:taskId", { params: TaskParams, success: Task, error: HttpApiError.NotFound }),
  HttpApiEndpoint.post("cancel", "/:taskId/cancel", {
    params: TaskParams, success: ClosedTask, error: [HttpApiError.NotFound, RefusedResponse],
  }),
).prefix("/api/tasks")
