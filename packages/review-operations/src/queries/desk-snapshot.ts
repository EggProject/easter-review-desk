import type { DeskSnapshot } from "@easter-review-desk/http-contract/events/events"
import { sharedTargets } from "@easter-review-desk/submission-access/targets"
import { jsonField } from "@easter-review-desk/storage/sql-json"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { readAllSubmissions } from "../submissions/read.ts"
import { readDecisionRecords } from "./decision-records.ts"
import { readReview } from "./review.ts"

const decodeIds = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ id: Schema.String })))

const decodeTargets = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  sessionId: Schema.NullOr(Schema.String),
  issueKey: Schema.NullOr(Schema.String),
})))

// Project the snapshot's current round and all submissions without reading pictures or marks.
export const readSharedTargets = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`
    SELECT ${jsonField(sql, sql`content`, "sessionId")} AS "sessionId",
           ${jsonField(sql, sql`content`, "issueKey")} AS "issueKey"
    FROM (SELECT DISTINCT ON (review_id) content FROM review_intake ORDER BY review_id, n DESC) latest
    UNION
    SELECT session_id, issue_key FROM submission
  `
  return sharedTargets(decodeTargets(rows))
})

export const readDeskSnapshot = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const ids = decodeIds(yield* sql`SELECT DISTINCT review_id AS id FROM review_intake ORDER BY id`)
    const reviews = yield* Effect.forEach(ids, ({ id }) => readReview(id))
    const decisions = (yield* readDecisionRecords()).map(({ decision }) => decision)
    const submissions = yield* readAllSubmissions
    const { sessions, issues } = yield* readSharedTargets
    return { reviews, decisions, submissions, sessions, issues } satisfies typeof DeskSnapshot.Type
  }))
})
