import { Decision } from "@easter-review-desk/contract/domain/decision"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

const decodeDecisions = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  ...Decision.fields,
  optionId: Schema.NullOr(Schema.String),
})))

export const earlierDecisions = Effect.fnUntraced(function* (issueKey: string, page: string) {
  const sql = yield* SqlClient.SqlClient
  return decodeDecisions(yield* sql`
    SELECT d.id, d.review_id AS "reviewId", d.review_title AS "reviewTitle", d.issue_key AS "issueKey",
      d.session_id AS "sessionId", d.outcome, d.option_id AS "optionId", d.option_label AS "optionLabel", d.note, d.at
    FROM review_decision d JOIN review_intake i ON i.decision_id = d.id
    WHERE d.issue_key = ${issueKey} AND i.page = ${page}
    ORDER BY d.at, d.id
  `).map(({ optionId, ...decision }): Decision => ({
    ...decision, ...(optionId === null ? {} : { optionId }),
  }))
})
