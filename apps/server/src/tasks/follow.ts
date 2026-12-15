import { WorkingTask } from "@easter-review-desk-mcp/contract/http/tasks/tasks"
import { DateTime, Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { readItem } from "../reviews/lifecycle/item.ts"
import { immediateResult } from "./immediate.ts"
import { taskFromRow } from "./task-row.ts"

const decodeWorking = Schema.decodeUnknownSync(WorkingTask)

export const follow = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const { status, title } = yield* readItem(reviewId)
    const result = yield* immediateResult(reviewId, status)
    if (result !== undefined) return result

    const [existing] = yield* sql`SELECT * FROM follow_task WHERE review_id = ${reviewId} AND status = 'working'`
    if (existing !== undefined) return decodeWorking(taskFromRow(existing))

    const createdAt = DateTime.formatIso(yield* DateTime.now)
    const [row] = yield* sql`
      INSERT INTO follow_task (task_id, review_id, n, title, created_at, last_updated_at)
      SELECT ${reviewId} || ':' || (COALESCE(MAX(n), 0) + 1), ${reviewId},
        COALESCE(MAX(n), 0) + 1, ${title}, ${createdAt}, ${createdAt}
      FROM follow_task WHERE review_id = ${reviewId}
      RETURNING *
    `
    return decodeWorking(taskFromRow(row))
  }))
})
