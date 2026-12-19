import { Schema } from "effect"
import { FollowResult, ItemResult, StopResult, WithdrawalResult } from "./results.ts"

export const TASK_POLL_INTERVAL_MS = 30_000

const fields = {
  taskId: Schema.NonEmptyString, title: Schema.String, createdAt: Schema.String, lastUpdatedAt: Schema.String,
  expiresAt: Schema.Null, pollInterval: Schema.Literal(TASK_POLL_INTERVAL_MS),
}
export const WorkingTask = Schema.Struct({ ...fields, status: Schema.Literal("working") })
export const ClosedTask = Schema.Union([
  Schema.Struct({ ...fields, status: Schema.Literal("completed"), result: Schema.Union([ItemResult, WithdrawalResult]) }),
  Schema.Struct({ ...fields, status: Schema.Literal("cancelled"), result: StopResult }),
])
export const Task = Schema.Union([WorkingTask, ClosedTask])
export const FollowResponse = Schema.Union([FollowResult, WorkingTask])
export const FollowRequest = Schema.Struct({ reviewId: Schema.NonEmptyString })
export const TaskParams = Schema.Struct({ taskId: Schema.NonEmptyString })
