import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Comment, type ReviewStatus } from "@easter-review-desk/domain-schemas/review"
import { ItemResult } from "@easter-review-desk/http-contract/tasks/results"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { jsonField } from "@easter-review-desk/storage/sql-json"

const decode = Schema.decodeUnknownSync(Schema.Struct({
  decision: Schema.NullOr(Schema.fromJsonString(Decision)),
  comments: Schema.fromJsonString(Schema.Array(Comment)),
  ownerWaiting: Schema.Literals([0, 1]),
}))
const itemResult = Schema.decodeUnknownSync(ItemResult)

export const immediateResult = Effect.fnUntraced(function* (reviewId: string, status: ReviewStatus) {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`
    SELECT
      (SELECT decision FROM follow_decision WHERE id = (
        SELECT decision_id FROM review_intake WHERE review_id = ${reviewId} ORDER BY n DESC LIMIT 1
      )) AS decision,
      COALESCE((SELECT comments FROM follow_comments WHERE review_id = ${reviewId}), '[]') AS comments,
      CASE WHEN EXISTS (
        SELECT 1 FROM review_comment
        WHERE review_id = ${reviewId} AND author = 'user' AND at > (SELECT MAX(column1) FROM (VALUES
          (COALESCE((SELECT MAX(at) FROM review_round WHERE review_id = ${reviewId}), '')),
          (COALESCE((SELECT MAX(at) FROM review_comment WHERE review_id = ${reviewId} AND author = 'agent'), '')),
          (COALESCE((SELECT MAX(${jsonField(sql, sql`marker`, "agentAt")}) FROM review_mark WHERE review_id = ${reviewId}), ''))
        ) AS latest)
      ) THEN 1 ELSE 0 END AS "ownerWaiting"
  `
  const { decision, comments, ownerWaiting } = decode(row)
  if (decision !== null) return itemResult({ status: "decided", comments, decision })
  if (status === "superseded") return { status: "withdrawn" } as const
  if (ownerWaiting === 1) return itemResult({ status, comments })
})
