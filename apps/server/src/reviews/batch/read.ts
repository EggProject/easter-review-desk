import type { Frame } from "@easter-review-desk-mcp/contract/domain/media"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { readItem } from "../lifecycle/item.ts"
import { agentMarks, readCurrentMarkRound } from "../marks/rounds.ts"
import { readOwnMarkRows } from "../marks/rows.ts"
import { BatchRefusal } from "./errors.ts"
import { readFrameResults } from "./results.ts"

const decodeTime = Schema.decodeUnknownSync(Schema.Struct({ at: Schema.String }))

export const readBatch = Effect.fnUntraced(function* (reviewId: string, writable = false) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const item = yield* readItem(reviewId)
    if (item.kind !== "batch") return yield* new BatchRefusal({ reason: "kind" })
    if (writable && item.status !== "waiting-user") return yield* new BatchRefusal({ reason: "status" })
    const round = yield* readCurrentMarkRound(reviewId)
    const [row] = yield* sql`SELECT at FROM review_round WHERE review_id = ${reviewId} AND n = ${round.n}`
    const { at } = decodeTime(row)
    const results = yield* readFrameResults(reviewId, round.n)
    const ownMarks = yield* readOwnMarkRows(reviewId, round.n)
    const marked = new Set(ownMarks.map(({ marker }) => marker.frameId))
    const pictures = new Map(round.media.pictures.map((picture) => [picture.path, picture]))
    const files = new Map(round.media.files.map((file) => [file.path, file]))
    const frames = (round.content.frames ?? []).map(({ id, page, image }): Frame => {
      const picture = pictures.get(image.path)
      const file = files.get(image.path)
      if (picture === undefined || file === undefined) throw new Error(`Missing stored media for frame ${id}`)
      const stored = results.get(id)
      const verdict = marked.has(id) ? "change" : stored?.verdict
      const shot = {
        id, src: `/api/media/${encodeURIComponent(file.name)}`, width: image.width,
        measuredWidth: picture.measuredWidth, height: picture.height, capturedAt: at, commit: image.commit,
      }
      return { id, page, shot, ...(verdict === undefined ? {} : { verdict }),
        ...(stored?.note === undefined ? {} : { note: stored.note }) }
    })
    return { item, round: round.n, frames, ownMarks, agentMarks: agentMarks(round) }
  }))
})
