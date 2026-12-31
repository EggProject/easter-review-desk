import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { dropTrigger } from "../../storage/sql/trigger.ts"
import { createTaskCloseTriggers } from "./tasks.ts"

const addTaskUpdatedAt = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`ALTER TABLE follow_task ADD COLUMN last_updated_at TEXT NOT NULL DEFAULT ''`
  yield* sql`UPDATE follow_task SET last_updated_at = created_at`
  yield* sql`ALTER TABLE review_lifecycle ADD COLUMN withdrawn_at TEXT`
  yield* dropTrigger("follow_task_on_decision", "review_decision")
  yield* dropTrigger("follow_task_on_owner_comment", "review_comment")
  yield* dropTrigger("follow_task_on_withdrawal", "review_lifecycle")
  yield* dropTrigger("follow_task_on_new_round", "review_intake")
  yield* createTaskCloseTriggers(true)
})

export const taskUpdatedAtMigration = { id: 8, name: "task-updated-at", run: addTaskUpdatedAt }
