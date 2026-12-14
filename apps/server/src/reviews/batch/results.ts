import { Frame } from "@easter-review-desk-mcp/contract/domain/media"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

export const FrameResult = Schema.Struct({
  id: Frame.fields.id,
  verdict: Schema.required(Frame.fields.verdict),
  note: Frame.fields.note,
})
export type FrameResult = typeof FrameResult.Type

const decodeRows = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  ...FrameResult.fields,
  note: Schema.NullOr(Schema.String),
})))

export const readFrameResults = Effect.fnUntraced(function* (reviewId: string, round: number) {
  const sql = yield* SqlClient.SqlClient
  const rows = decodeRows(yield* sql`
    SELECT frame_id AS id, verdict, note FROM review_frame_result
    WHERE review_id = ${reviewId} AND round = ${round}
  `)
  return new Map(rows.map(({ note, ...row }) => [row.id, { ...row, ...(note === null ? {} : { note }) }]))
})

export const writeFrameResult = Effect.fnUntraced(function* (reviewId: string, round: number, result: FrameResult) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    INSERT INTO review_frame_result (review_id, round, frame_id, verdict, note)
    VALUES (${reviewId}, ${round}, ${result.id}, ${result.verdict}, ${result.note ?? null})
    ON CONFLICT (review_id, round, frame_id) DO UPDATE SET verdict = excluded.verdict, note = excluded.note
  `
})
