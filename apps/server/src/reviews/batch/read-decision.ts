import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { FrameResult } from "./results.ts"

const decode = Schema.decodeUnknownSync(Schema.Struct({
  ...Decision.fields,
  frames: Schema.fromJsonString(Schema.Array(Schema.Struct({
    ...FrameResult.fields,
    note: Schema.NullOr(Schema.String),
  }))),
}))

export const readBatchDecision = Effect.fnUntraced(function* (decisionId: string) {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`
    SELECT d.id, d.review_id AS reviewId, d.review_title AS reviewTitle, d.issue_key AS issueKey,
      d.session_id AS sessionId, d.outcome, d.option_label AS optionLabel, d.note, d.at,
      (SELECT json_group_array(json_object('id', r.frame_id, 'verdict', r.verdict, 'note', r.note) ORDER BY f.key)
        FROM json_each(i.content, '$.frames') f JOIN review_frame_result r
          ON r.review_id = i.review_id AND r.round = i.n AND r.frame_id = json_extract(f.value, '$.id')) AS frames
    FROM review_decision d JOIN review_intake i ON i.decision_id = d.id
    WHERE d.id = ${decisionId} AND json_extract(i.content, '$.kind') = 'batch'
  `
  if (row === undefined) return undefined
  const { frames, ...decision } = decode(row)
  return { ...decision, frames: frames.map(({ note, ...frame }) => ({
    ...frame, ...(note === null ? {} : { note }),
  })) }
})
