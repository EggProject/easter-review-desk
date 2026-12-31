import type { DeskSnapshot } from "@easter-review-desk/http-contract/events/events"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { readAllSubmissions } from "../submissions/read.ts"
import { readDecisionRecords } from "./decision-records.ts"
import { readReview } from "./review.ts"
import { readSharedTargets } from "./shared-targets.ts"

export { readSharedTargets }

const decodeIds = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ id: Schema.String })))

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
