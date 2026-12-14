import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { MissingReview } from "../lifecycle/errors.ts"
import { agentMarks, readMarkRounds } from "./rounds.ts"
import { readOwnMarkRows } from "./rows.ts"

export const readMarks = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const rounds = yield* readMarkRounds(reviewId)
    if (rounds.length === 0) return yield* new MissingReview({ reviewId })
    const own = yield* readOwnMarkRows(reviewId)
    return rounds.map((round) => ({
      ...round,
      markers: [...agentMarks(round), ...own.filter((row) => row.round === round.n).map(({ marker }) => marker)],
    }))
  }))
})
