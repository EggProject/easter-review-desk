import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { FollowRequest, FollowResponse, Task, TaskParams } from "./tasks.ts"

export const TasksGroup = HttpApiGroup.make("tasks").add(
  HttpApiEndpoint.post("follow", "/", { payload: FollowRequest, success: FollowResponse }),
  HttpApiEndpoint.get("read", "/:taskId", { params: TaskParams, success: Task }),
).prefix("/api/tasks")
