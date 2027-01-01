import type { WithdrawResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { DateTime, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { hasColumn } from "@easter-review-desk/storage/sql-columns"
import { LifecycleRefusal } from "./errors.ts"
import { readItem } from "./item.ts"
import { writeTransaction } from "../../write-transaction.ts"

export const withdraw = Effect.fnUntraced(function* (reviewId: string, reason: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* writeTransaction(sql, Effect.gen(function* () {
    const item = yield* readItem(reviewId)
    if (!reason.trim()) return yield* new LifecycleRefusal({ reason: "reason" })
    if (item.status !== "waiting-user" && item.status !== "waiting-agent") {
      return yield* new LifecycleRefusal({ reason: "status" })
    }
    // Lifecycle stores can run independently of the task migrations.
    const timestamp = (yield* hasColumn("review_lifecycle", "withdrawn_at"))
      ? sql`, withdrawn_at = ${DateTime.formatIso(yield* DateTime.now)}`
      : sql``
    yield* sql`
      UPDATE review_lifecycle SET status = 'superseded', withdrawal_reason = ${reason}${timestamp}
      WHERE review_id = ${reviewId}
    `
    return { reviewId, status: "superseded", reason } satisfies WithdrawResponse
  }))
})
