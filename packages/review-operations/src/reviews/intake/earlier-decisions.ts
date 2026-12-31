import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { DecisionRow, readDecisionRow } from "../lifecycle/decision-row.ts"

const decodeDecisions = Schema.decodeUnknownSync(Schema.Array(DecisionRow))

export const earlierDecisions = Effect.fnUntraced(function* (issueKey: string, page: string) {
  const sql = yield* SqlClient.SqlClient
  return decodeDecisions(yield* sql`
    SELECT d.id, d.review_id AS "reviewId", d.review_title AS "reviewTitle", d.issue_key AS "issueKey",
      d.session_id AS "sessionId", d.outcome, d.option_id AS "optionId", d.option_label AS "optionLabel", d.note, d.at, d.batch
    FROM review_decision d JOIN review_intake i ON i.decision_id = d.id
    WHERE d.issue_key = ${issueKey} AND i.page = ${page}
    ORDER BY d.at, d.id
  `).map(readDecisionRow)
})
