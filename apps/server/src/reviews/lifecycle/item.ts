import { Option, ReviewStatus } from "@easter-review-desk-mcp/contract/domain/review"
import { ReviewKindSchema } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Effect, Schema, Struct } from "effect"
import { SqlClient } from "effect/sql"
import { MissingReview } from "./errors.ts"

export const StoredOptions = Schema.fromJsonString(Schema.Array(Schema.Struct(Struct.pick(Option.fields, ["id", "label"]))))

const ItemFacts = {
  kind: ReviewKindSchema,
  title: Schema.String,
  issueKey: Schema.String,
  sessionId: Schema.String,
  options: StoredOptions,
}

const Item = Schema.Struct({
  ...ItemFacts,
  status: ReviewStatus,
  withdrawalReason: Schema.NullOr(Schema.String),
})

export type RoundFacts = Pick<typeof Item.Type, keyof typeof ItemFacts>

export const readItem = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`
    SELECT kind, title, issue_key AS issueKey, session_id AS sessionId, options,
      status, withdrawal_reason AS withdrawalReason
    FROM review_lifecycle WHERE review_id = ${reviewId}
  `
  if (row === undefined) return yield* new MissingReview({ reviewId })
  return Schema.decodeUnknownSync(Item)(row)
})
