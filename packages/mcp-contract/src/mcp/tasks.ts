import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { Schema } from "effect"
import { TASK_POLL_INTERVAL_MS } from "@easter-review-desk/http-contract/tasks/tasks"
import { jsonRpc } from "./errors.ts"
import { ReviewItem } from "./review-get.ts"
import { callToolResult } from "./tool-result.ts"
import { Timestamp } from "./wire-values.ts"

const metadata = {
  taskId: Schema.NonEmptyString,
  createdAt: Timestamp,
  lastUpdatedAt: Timestamp,
  ttlMs: Schema.Null,
  pollIntervalMs: Schema.Literals([TASK_POLL_INTERVAL_MS]),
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

const poll = {
  ...metadata,
  _meta: Schema.Struct({
    "io.modelcontextprotocol/serverInfo": Schema.Struct({
      name: Schema.Literal("review-desk"),
      version: Schema.Literal(contractConfig.taskVersion),
    }),
  }),
  resultType: Schema.Literals(["complete"]),
  statusMessage: Schema.optionalKey(Schema.String),
}
const Working = Schema.Struct({ ...poll, status: Schema.Literals(["working"]), statusMessage: Schema.String })
const Completed = Schema.Struct({ ...poll, status: Schema.Literals(["completed"]), result: FollowAnswer })
const Cancelled = Schema.Struct({ ...poll, status: Schema.Literals(["cancelled"]) })

export const TasksGetResponse = Schema.Struct({ ...jsonRpc, result: Schema.Union([Working, Completed, Cancelled]) })
export type TasksGetResponse = typeof TasksGetResponse.Type

export const TasksCancelResponse = Schema.Struct({
  ...jsonRpc,
  result: Schema.Struct({
    resultType: Schema.Literal("complete"),
    _meta: poll._meta,
  }),
})
export type TasksCancelResponse = typeof TasksCancelResponse.Type
