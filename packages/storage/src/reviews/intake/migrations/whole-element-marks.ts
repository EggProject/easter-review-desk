import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import type { Migration } from "../../../storage/migrator.ts"

const decodeRound = Schema.decodeUnknownSync(Schema.Struct({
  reviewId: Schema.String,
  n: Schema.Int,
  content: Schema.fromJsonString(Schema.Unknown),
}))
// Validate the parsed value in place so every other stored field survives the update.
const hasMarkers = Schema.is(Schema.Struct({
  markers: Schema.Array(Schema.Struct({
    x: Schema.Number, y: Schema.Number, w: Schema.Number, h: Schema.Number, anchor: Schema.optional(Schema.Unknown),
  })),
}))

// review_send used to store an element mark that has no area with a zero size, so nothing was drawn on the page.
const run = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`SELECT review_id AS "reviewId", n, content FROM review_intake WHERE content LIKE '%"anchor"%'`
  for (const row of rows) {
    const { reviewId, n, content } = decodeRound(row)
    if (!hasMarkers(content)) continue
    const markers = content.markers.map((mark) =>
      mark.anchor !== undefined && mark.x === 0 && mark.y === 0 && mark.w === 0 && mark.h === 0
        ? { ...mark, w: 1, h: 1 } : mark)
    if (markers.every((mark, index) => mark === content.markers[index])) continue
    yield* sql`UPDATE review_intake SET content = ${JSON.stringify({ ...content, markers })}
      WHERE review_id = ${reviewId} AND n = ${n}`
  }
})

export const wholeElementMarksMigration: Migration = { id: 12, name: "whole-element-marks", run }
