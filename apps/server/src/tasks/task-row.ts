import { FollowResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import { Task, TASK_POLL_INTERVAL_MS } from "@easter-review-desk-mcp/contract/http/tasks/tasks"
import { Schema } from "effect"

const decodeRow = Schema.decodeUnknownSync(Schema.Struct({
  task_id: Schema.String,
  title: Schema.String,
  created_at: Schema.String,
  last_updated_at: Schema.String,
  status: Schema.String,
  result: Schema.NullOr(Schema.fromJsonString(FollowResult)),
}))
const decodeTask = Schema.decodeUnknownSync(Task)

export const taskFromRow = (value: unknown) => {
  const { task_id, title, created_at, last_updated_at, status, result } = decodeRow(value)
  return decodeTask({
    taskId: task_id, title, createdAt: created_at, lastUpdatedAt: last_updated_at, status,
    expiresAt: null, pollInterval: TASK_POLL_INTERVAL_MS,
    ...(result === null ? {} : { result }),
  })
}
