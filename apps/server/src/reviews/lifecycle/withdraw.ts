import type { WithdrawResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { DateTime, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { LifecycleRefusal } from "./errors.ts"
import { readItem } from "./item.ts"

export const withdraw = Effect.fnUntraced(function* (reviewId: string, reason: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const item = yield* readItem(reviewId)
    if (!reason.trim()) return yield* new LifecycleRefusal({ reason: "reason" })
    if (item.status !== "waiting-user" && item.status !== "waiting-agent") {
      return yield* new LifecycleRefusal({ reason: "status" })
    }
    // Lifecycle stores can run independently of the task migrations.
    const [withdrawnAtColumn] = yield* sql`SELECT name FROM pragma_table_info('review_lifecycle') WHERE name = 'withdrawn_at'`
    const timestamp = withdrawnAtColumn === undefined
      ? sql``
      : sql`, withdrawn_at = ${DateTime.formatIso(yield* DateTime.now)}`
    yield* sql`
      UPDATE review_lifecycle SET status = 'superseded', withdrawal_reason = ${reason}${timestamp}
      WHERE review_id = ${reviewId}
    `
    return { reviewId, status: "superseded", reason } satisfies WithdrawResponse
  }))
})
