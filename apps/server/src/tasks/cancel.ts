import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { readTask } from "./read.ts"

export const cancelTask = Effect.fnUntraced(function* (taskId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    yield* sql`
      UPDATE follow_task SET status = 'cancelled', result = json_object('status', 'stopped')
      WHERE task_id = ${taskId} AND status = 'working'
    `
    const task = yield* readTask(taskId)
    if (task.status === "working") return yield* Effect.die(new Error("Cancellation left a working task"))
    return task
  }))
})
