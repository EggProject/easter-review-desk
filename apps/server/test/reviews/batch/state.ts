import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { readBatch, readBatchDecision, readLifecycle } from "@easter-review-desk/review-operations/review-operations"

export const readFixtureState = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const batch = yield* readBatch(reviewId)
    const { decisions, ...lifecycle } = yield* readLifecycle(reviewId)
    const stored = yield* Effect.forEach(decisions, ({ id }) => readBatchDecision(id))
    return {
      ...lifecycle,
      id: reviewId,
      round: batch.round,
      frames: batch.frames,
      markers: [...batch.agentMarks, ...batch.ownMarks.map(({ marker }) => marker)],
      decisions: stored,
      decision: stored.at(-1),
    }
  }))
})
