import { Decision } from "@easter-review-desk/contract/domain/decision"
import type { DecisionDetail } from "@easter-review-desk/contract/http/queries/shapes"
import { UploadMeta } from "@easter-review-desk/contract/http/reviews/requests"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { openMedia } from "../media/files/read.ts"
import { readFrameResults } from "../reviews/batch/results.ts"
import { RoundMedia } from "../reviews/intake/media.ts"
import { namesIn } from "../reviews/intake/references.ts"
import { IntakeFolder } from "../reviews/intake/save.ts"
import { decisionOptionLabel } from "../reviews/lifecycle/decide.ts"
import { agentMarks } from "../reviews/marks/rounds.ts"
import { readStoredMarkRows } from "../reviews/marks/rows.ts"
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
    SELECT d.id, d.review_id AS "reviewId", d.review_title AS "reviewTitle", d.issue_key AS "issueKey",
      d.session_id AS "sessionId", d.outcome, d.option_id AS "optionId", d.option_label AS "optionLabel",
      d.note, d.at, i.n, r.at AS "roundAt", i.content, i.media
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
  const results = content.kind === "batch" ? yield* readFrameResults(decision.reviewId, n) : undefined
  if (results !== undefined && !content.frames?.length) return yield* Effect.die(new Error(`Missing archived frames for ${key}`))
  const frames = content.frames === undefined ? undefined : yield* Effect.forEach(content.frames, Effect.fnUntraced(function* ({ id, page, image }) {
    const result = results?.get(id)
    if (results !== undefined && result === undefined) return yield* Effect.die(new Error(`Missing archived result for ${key}: ${id}`))
    return { ...result, id, page, shot: shot(id, image) }
  }))

  const rows = yield* readStoredMarkRows(decision.reviewId, n)
  const folder = yield* IntakeFolder
  const storedPaths = new Set(media.files.map(({ path }) => path))
  for (const path of namesIn(content)) {
    if (!storedPaths.has(path)) return yield* Effect.die(new Error(`Missing archived media for ${key}: ${path}`))
  }
  const requireMedia = (name: string) => Effect.scoped(openMedia(folder, name)).pipe(
    Effect.catchTag("NotFound", () => Effect.die(new Error(`Missing archived media for ${key}: ${name}`))),
  )
  for (const { name } of media.files) yield* requireMedia(name)
  for (const { capture } of rows) {
    if (capture !== null) yield* requireMedia(capture)
  }
  return {
    decision: {
      ...decision,
      optionLabel: decisionOptionLabel(decision.outcome, optionId, decision.optionLabel),
      ...(optionId === null ? {} : { optionId }),
    },
    round: {
      n, question: content.question, kind: content.kind, options,
      markers: [...agentMarks({ n, content, media }), ...rows.map(({ marker }) => marker)],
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
