import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { taskFromRow } from "./task-row.ts"

export class MissingTask extends Schema.TaggedError<MissingTask>()("MissingTask", { taskId: Schema.String }) {}

export const readTask = Effect.fnUntraced(function* (taskId: string) {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`SELECT * FROM follow_task WHERE task_id = ${taskId}`
  if (row === undefined) return yield* new MissingTask({ taskId })
  return taskFromRow(row)
})
