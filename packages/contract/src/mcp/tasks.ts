import { Schema } from "effect"
import { jsonRpc } from "./errors.ts"
import { ReviewItem } from "./review-get.ts"
import { callToolResult } from "./tool-result.ts"
import { Timestamp } from "./wire-values.ts"

const metadata = {
  taskId: Schema.String,
  createdAt: Timestamp,
  lastUpdatedAt: Timestamp,
  ttlMs: Schema.Null,
  pollIntervalMs: Schema.Literals([30000]),
}

export const WorkingTask = Schema.Struct({
  ...metadata,
  resultType: Schema.Literals(["task"]),
  status: Schema.Literals(["working"]),
  statusMessage: Schema.String,
})
export type WorkingTask = typeof WorkingTask.Type

export const FollowAnswer = callToolResult(ReviewItem)
export type FollowAnswer = typeof FollowAnswer.Type

const terminal = {
  ...metadata,
  resultType: Schema.Literals(["complete"]),
  statusMessage: Schema.optionalKey(Schema.String),
}
const Completed = Schema.Struct({ ...terminal, status: Schema.Literals(["completed"]), result: FollowAnswer })
const Cancelled = Schema.Struct({ ...terminal, status: Schema.Literals(["cancelled"]) })

export const TasksGetResponse = Schema.Struct({ ...jsonRpc, result: Schema.Union([Completed, Cancelled]) })
export type TasksGetResponse = typeof TasksGetResponse.Type

export const TasksCancelResponse = Schema.Struct({
  ...jsonRpc,
  result: Schema.Struct({ resultType: Schema.Literal("complete") }),
})
export type TasksCancelResponse = typeof TasksCancelResponse.Type
