import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { readBatch } from "../reviews/batch/read.ts"
import { MissingReview } from "../reviews/lifecycle/errors.ts"
import { readLifecycle } from "../reviews/lifecycle/read.ts"
import { readMarks } from "../reviews/marks/read.ts"
import { reviewContent } from "./review-content.ts"

const decode = Schema.decodeUnknownSync(SnapshotResponse)
const decisionLink = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.NullOr(Schema.String) }))

export const readReview = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const { status, rounds, comments, decisions } = yield* readLifecycle(id)
    const current = (yield* readMarks(id)).at(-1)
    const latest = rounds.at(-1)
    if (current === undefined || latest === undefined) return yield* new MissingReview({ reviewId: id })
    const [link] = yield* sql`SELECT decision_id AS id FROM review_intake WHERE review_id = ${id} AND n = ${current.n}`
    const { id: decisionId } = decisionLink(link)
    const decision = decisions.find((record) => record.id === decisionId)
    const { kind, title, question, issueKey, sessionId, page, tags } = current.content
    const frames = kind === "batch" ? (yield* readBatch(id)).frames : undefined
    return decode({
      id, kind, title, question, issueKey, sessionId, page, tags, status,
      createdAt: latest.at, rounds, comments, markers: current.markers, frames,
      ...reviewContent(current, latest.at, `${id}/${String(current.n)}`),
      ...(decision === undefined ? {} : { decisionId: decision.id, decision }),
    })
  }))
})
