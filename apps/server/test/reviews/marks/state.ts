import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { MissingReview, readLifecycle, readMarks } from "@easter-review-desk/review-operations/review-operations"

export const readFixtureState = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const lifecycle = yield* readLifecycle(reviewId)
    const marks = yield* readMarks(reviewId)
    const rounds = marks.map(({ n, content, media, markers }) => ({
      ...content, ...lifecycle.rounds.find((round) => round.n === n), n, media, markers,
    }))
    const latest = rounds.at(-1)
    if (latest === undefined) return yield* new MissingReview({ reviewId })
    return { ...lifecycle, ...latest, id: reviewId, rounds }
  }))
})
