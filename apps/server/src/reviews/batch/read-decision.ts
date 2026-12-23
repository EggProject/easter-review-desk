import { UploadMeta } from "@easter-review-desk/contract/http/reviews/requests"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { DecisionRow, readDecisionRow } from "../lifecycle/decision-row.ts"
import { readFrameResults } from "./results.ts"

const decode = Schema.decodeUnknownSync(Schema.Struct({
  ...DecisionRow.fields,
  n: Schema.Int,
  content: Schema.fromJsonString(UploadMeta),
}))

export const readBatchDecision = Effect.fnUntraced(function* (decisionId: string) {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`
    SELECT d.id, d.review_id AS "reviewId", d.review_title AS "reviewTitle", d.issue_key AS "issueKey",
      d.session_id AS "sessionId", d.outcome, d.option_id AS "optionId",
      d.option_label AS "optionLabel", d.note, d.at, d.batch, i.n, i.content
    FROM review_decision d JOIN review_intake i ON i.decision_id = d.id
    WHERE d.id = ${decisionId}
  `
  if (row === undefined) return undefined
  const { n, content, ...decision } = decode(row)
  if (content.kind !== "batch") return undefined
  // The archived results follow the order of the round's frames.
  const results = yield* readFrameResults(decision.reviewId, n)
  const frames = (content.frames ?? []).flatMap(({ id }) => {
    const result = results.get(id)
    return result === undefined ? [] : [result]
  })
  return { ...readDecisionRow(decision), frames }
})
