import type { DecisionFilters } from "@easter-review-desk/contract/http/queries/shapes"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { decisionOptionLabel } from "../reviews/lifecycle/decide.ts"
import { DecisionRow, readDecisionRow } from "../reviews/lifecycle/decision-row.ts"

const decodeRows = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  ...DecisionRow.fields,
  page: Schema.NullOr(Schema.String),
})))

export const readDecisionRecords = Effect.fnUntraced(function* ({ issue, outcome }: DecisionFilters = {}) {
  const sql = yield* SqlClient.SqlClient
  const byIssue = issue === undefined ? sql`` : sql`AND d.issue_key = ${issue}`
  const byOutcome = outcome === undefined ? sql`` : sql`AND d.outcome = ${outcome}`
  const rows = decodeRows(yield* sql`
    SELECT d.id, d.review_id AS "reviewId", d.review_title AS "reviewTitle", d.issue_key AS "issueKey",
      d.session_id AS "sessionId", d.outcome, d.option_id AS "optionId", d.option_label AS "optionLabel",
      d.note, d.at, d.batch, i.page
    FROM review_decision d LEFT JOIN review_intake i ON i.decision_id = d.id
    WHERE 1 = 1 ${byIssue} ${byOutcome}
    ORDER BY d.at DESC, d.id DESC
  `)
  return rows.map(({ page, ...row }) => ({
    page,
    decision: {
      ...readDecisionRow(row),
      optionLabel: decisionOptionLabel(row.outcome, row.optionId, row.optionLabel),
    },
  }))
})
