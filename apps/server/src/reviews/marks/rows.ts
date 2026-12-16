import { MarkerResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect, Schema, Struct } from "effect"
import { SqlClient } from "effect/sql"

const MarkerData = Schema.fromJsonString(Schema.Struct({
  ...Struct.omit(MarkerResponse.fields, ["id", "n", "author"]),
  author: Schema.optional(Schema.Literal("agent")),
  agentAt: Schema.optional(Schema.String),
}))
const encode = Schema.encodeSync(MarkerData)
export const encodeMark = ({ author, ...marker }: MarkerResponse, agentAt?: string) =>
  encode({ ...marker, ...(author === "agent" ? { author, agentAt } : {}) })
const decodeRows = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  id: Schema.String,
  n: Schema.Int,
  round: Schema.Int,
  marker: MarkerData,
  capture: Schema.NullOr(Schema.String),
})))

export const readStoredMarkRows = Effect.fnUntraced(function* (reviewId: string, round?: number) {
  const sql = yield* SqlClient.SqlClient
  const scope = round === undefined ? sql`` : sql`AND round = ${round}`
  return decodeRows(yield* sql`
    SELECT id, n, round, marker, capture FROM review_mark
    WHERE review_id = ${reviewId} ${scope} ORDER BY n
  `).map(({ id, n, round, marker, capture }) => ({
    round, capture,
    marker: { ...Struct.omit(marker, ["agentAt"]), id, n, author: marker.author ?? "user" } satisfies MarkerResponse,
  }))
})

export const readOwnMarkRows = (reviewId: string, round: number) =>
  readStoredMarkRows(reviewId, round).pipe(Effect.map((rows) => rows.filter(({ marker }) => marker.author === "user")))

const decodeNumber = Schema.decodeUnknownSync(Schema.Struct({ n: Schema.Int }))

export const nextMarkNumber = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  const [row] = yield* sql`
    SELECT MAX(
      COALESCE((SELECT MAX(n) FROM review_mark WHERE review_id = ${reviewId}), 0),
      COALESCE((SELECT MAX(COALESCE(marker.value ->> '$.n', CAST(marker.key AS INTEGER) + 1))
        FROM review_intake, json_each(content, '$.markers') AS marker
        WHERE review_id = ${reviewId}), 0)
    ) + 1 AS n
  `
  return decodeNumber(row).n
})

export const hasMarkNumber = Effect.fnUntraced(function* (reviewId: string, n: number) {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`
    SELECT 1 FROM review_mark WHERE review_id = ${reviewId} AND n = ${n}
    UNION ALL
    SELECT 1 FROM review_intake, json_each(content, '$.markers') AS marker
    WHERE review_id = ${reviewId} AND COALESCE(marker.value ->> '$.n', CAST(marker.key AS INTEGER) + 1) = ${n}
    LIMIT 1
  `
  return rows.length !== 0
})
