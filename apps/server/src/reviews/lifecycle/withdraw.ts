import type { WithdrawResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect } from "effect"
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
    yield* sql`UPDATE review_lifecycle SET status = 'superseded', withdrawal_reason = ${reason} WHERE review_id = ${reviewId}`
    return { reviewId, status: "superseded", reason } satisfies WithdrawResponse
  }))
})
