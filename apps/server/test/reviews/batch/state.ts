import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { readBatchDecision } from "../../../src/reviews/batch/read-decision.ts"
import { readBatch } from "../../../src/reviews/batch/read.ts"
import { readLifecycle } from "../../../src/reviews/lifecycle/read.ts"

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
