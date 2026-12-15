import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { createTaskCloseTriggers } from "./tasks.ts"

const addTaskUpdatedAt = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`ALTER TABLE follow_task ADD COLUMN last_updated_at TEXT NOT NULL DEFAULT ''`
  yield* sql`UPDATE follow_task SET last_updated_at = created_at`
  yield* sql`ALTER TABLE review_lifecycle ADD COLUMN withdrawn_at TEXT`
  yield* sql`DROP TRIGGER follow_task_on_decision`
  yield* sql`DROP TRIGGER follow_task_on_owner_comment`
  yield* sql`DROP TRIGGER follow_task_on_withdrawal`
  yield* sql`DROP TRIGGER follow_task_on_new_round`
  yield* createTaskCloseTriggers(true)
})

export const taskUpdatedAtMigration = { id: 8, name: "task-updated-at", run: addTaskUpdatedAt }
