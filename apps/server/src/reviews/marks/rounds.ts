import { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import type { MarkerResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { RoundMedia } from "../intake/media.ts"
import { MissingReview } from "../lifecycle/errors.ts"

const decodeRounds = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  n: Schema.Int,
  content: Schema.fromJsonString(UploadMeta),
  media: RoundMedia,
})))

export type MarkRound = ReturnType<typeof decodeRounds>[number]

export const agentMarks = ({ n: round, content }: MarkRound): readonly MarkerResponse[] =>
  (content.markers ?? []).map((marker, index) => {
    // Rounds saved before numbers were stored used array positions for their IDs.
    const n = marker.n ?? index + 1
    return { ...marker, id: `agent-${String(round)}-${String(n)}`, n }
  })

export const readMarkRounds = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return decodeRounds(yield* sql`
    SELECT n, content, media FROM review_intake WHERE review_id = ${reviewId} ORDER BY n
  `)
})

export const readCurrentMarkRound = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  const [round] = decodeRounds(yield* sql`
    SELECT n, content, media FROM review_intake WHERE review_id = ${reviewId} ORDER BY n DESC LIMIT 1
  `)
  if (round === undefined) return yield* new MissingReview({ reviewId })
  return round
})
