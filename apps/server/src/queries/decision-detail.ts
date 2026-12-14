import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import type { DecisionDetail } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { RoundMedia } from "../reviews/intake/media.ts"
import { reviewContent, roundMedia } from "./review-content.ts"

const decode = Schema.decodeUnknownSync(Schema.Struct({
  ...Decision.fields,
  optionId: Schema.NullOr(Schema.String),
  n: Schema.Int,
  roundAt: Schema.String,
  content: Schema.fromJsonString(UploadMeta),
  media: RoundMedia,
}))

export const readDecisionDetail = Effect.fnUntraced(function* (decisionId: string) {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`
    SELECT d.id, d.review_id AS reviewId, d.review_title AS reviewTitle, d.issue_key AS issueKey,
      d.session_id AS sessionId, d.outcome, d.option_id AS optionId, d.option_label AS optionLabel,
      d.note, d.at, i.n, r.at AS roundAt, i.content, i.media
    FROM review_decision d
    JOIN review_intake i ON i.decision_id = d.id
    JOIN review_round r ON r.review_id = i.review_id AND r.n = i.n
    WHERE d.id = ${decisionId}
  `
  if (row === undefined) return undefined

  const { n, roundAt, content, media, optionId, ...decision } = decode(row)
  const key = `${decision.reviewId}/${String(n)}`
  const { options, sides, panes, current, src, before, after } = reviewContent({ n, content, media }, roundAt, key)
  const { shot } = roundMedia(media, roundAt, key)
  const frames = content.frames?.map(({ id, page, image }) => ({ id, page, shot: shot(id, image) }))
  return {
    decision: { ...decision, ...(optionId === null ? {} : { optionId }) },
    round: {
      n, question: content.question, kind: content.kind, options,
      ...(sides === undefined ? {} : { sides }),
      ...(panes === undefined ? {} : { panes }),
      ...(current === undefined ? {} : { current }),
      ...(src === undefined ? {} : { src }),
      ...(before === undefined ? {} : { before }),
      ...(after === undefined ? {} : { after }),
      ...(frames === undefined ? {} : { frames }),
    },
  } satisfies typeof DecisionDetail.Type
})
