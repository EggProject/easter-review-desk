import { Decision } from "@easter-review-desk/contract/domain/decision"
import { Comment, Outcome, Round } from "@easter-review-desk/contract/domain/review"
import { Effect, Schema, Struct } from "effect"
import { SqlClient } from "effect/sql"
import { commentId } from "./comment.ts"
import { decisionOptionLabel } from "./decide.ts"
import { decisionNumber } from "./decision-id.ts"
import { readItem } from "./item.ts"

const decodeRounds = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  ...Round.fields,
  outcome: Schema.NullOr(Outcome),
  note: Schema.NullOr(Schema.String),
})))
const decodeDecisions = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  ...Decision.fields,
  optionId: Schema.NullOr(Schema.String),
})))
const decodeComments = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  ...Struct.omit(Comment.fields, ["id"]),
  n: Schema.Int,
})))
const decodeWaiting = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ reviewId: Schema.String })))

export const readLifecycle = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const { status, withdrawalReason } = yield* readItem(reviewId)
    const rounds = decodeRounds(yield* sql`
      SELECT n, at, summary, outcome, note FROM review_round WHERE review_id = ${reviewId} ORDER BY n
    `).map(({ outcome, note, ...round }): Round => ({
      ...round, ...(outcome === null ? {} : { outcome }), ...(note === null ? {} : { note }),
    }))
    const decisions = decodeDecisions(yield* sql`
      SELECT id, review_id AS "reviewId", review_title AS "reviewTitle", issue_key AS "issueKey",
        session_id AS "sessionId", outcome, option_id AS "optionId", option_label AS "optionLabel", note, at
      FROM review_decision WHERE review_id = ${reviewId} ORDER BY id
    `).toSorted((left, right) => decisionNumber(left.id) - decisionNumber(right.id)).map(({ optionId, ...decision }): Decision => ({
      ...decision,
      optionLabel: decisionOptionLabel(decision.outcome, optionId, decision.optionLabel),
      ...(optionId === null ? {} : { optionId }),
    }))
    const comments = decodeComments(yield* sql`
      SELECT n, author, text, at FROM review_comment WHERE review_id = ${reviewId} ORDER BY n
    `).map(({ n, ...comment }): Comment => ({ id: commentId(reviewId, n), ...comment }))
    return { status, rounds, decisions, comments, withdrawalReason }
  }))
})

export const readWaiting = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`SELECT review_id AS "reviewId" FROM review_lifecycle WHERE status = 'waiting-user' ORDER BY review_id`
  return decodeWaiting(rows).map(({ reviewId }) => reviewId)
})
