import { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { RoundMedia } from "../../../src/reviews/intake/media.ts"
import { MissingReview } from "../../../src/reviews/lifecycle/errors.ts"
import { readLifecycle } from "../../../src/reviews/lifecycle/read.ts"

const decodeRows = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  n: Schema.Int,
  content: Schema.fromJsonString(UploadMeta),
  media: RoundMedia,
  decisionId: Schema.NullOr(Schema.String),
})))

export const readState = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const lifecycle = yield* readLifecycle(reviewId)
    const rows = decodeRows(yield* sql`
      SELECT n, content, media, decision_id AS decisionId
      FROM review_intake WHERE review_id = ${reviewId} ORDER BY n
    `)
    const rounds = rows.map(({ n, content, media, decisionId }) => ({
      ...content, ...lifecycle.rounds.find((round) => round.n === n), n, media, decisionId,
    }))
    const latest = rounds.at(-1)
    if (latest === undefined) return yield* new MissingReview({ reviewId })
    return { ...latest, id: reviewId, status: lifecycle.status, rounds, decisions: lifecycle.decisions }
  }))
})
