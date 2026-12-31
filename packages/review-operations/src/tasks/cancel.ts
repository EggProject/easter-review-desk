import { DateTime, Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { readTask } from "./read.ts"

export class TaskAlreadyClosed extends Schema.TaggedError<TaskAlreadyClosed>()("TaskAlreadyClosed", {}) {}

export const cancelTask = Effect.fnUntraced(function* (taskId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const task = yield* readTask(taskId)
    if (task.status !== "working") return yield* new TaskAlreadyClosed()
    const result = { status: "stopped" } as const
    const lastUpdatedAt = DateTime.formatIso(yield* DateTime.now)
    yield* sql`
      UPDATE follow_task SET status = 'cancelled', result = ${JSON.stringify(result)}, last_updated_at = ${lastUpdatedAt}
      WHERE task_id = ${taskId} AND status = 'working'
    `
    return { ...task, status: "cancelled", result, lastUpdatedAt } as const
  }))
})
