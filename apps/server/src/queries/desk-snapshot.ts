import type { DeskSnapshot } from "@easter-review-desk/contract/http/events/events"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { readAllSubmissions } from "../submissions/read.ts"
import { readDecisionRecords } from "./decision-records.ts"
import { readReview } from "./review.ts"

const decodeIds = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ id: Schema.String })))

const collator = new Intl.Collator("hu", { numeric: true, sensitivity: "base" })
const compareValues = (left: string, right: string) =>
  collator.compare(left, right) || (left < right ? -1 : left > right ? 1 : 0)

export const isKnownValue = (value: string | undefined): value is string => value !== undefined && value !== ""

const knownValues = (values: ReadonlyArray<string | undefined>) =>
  [...new Set(values.filter(isKnownValue))].sort(compareValues)

export const readDeskSnapshot = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const ids = decodeIds(yield* sql`SELECT DISTINCT review_id AS id FROM review_intake ORDER BY id`)
    const reviews = yield* Effect.forEach(ids, ({ id }) => readReview(id))
    const decisions = (yield* readDecisionRecords()).map(({ decision }) => decision)
    const submissions = yield* readAllSubmissions
    const sessions = knownValues([
      ...reviews.map(({ sessionId }) => sessionId),
      ...submissions.map(({ sessionId }) => sessionId),
    ]).map((id) => ({ id, folder: "" }))
    const issues = knownValues([
      ...reviews.map(({ issueKey }) => issueKey),
      ...submissions.map(({ issueKey }) => issueKey),
    ]).map((key) => ({ key, title: "" }))
    return { reviews, decisions, submissions, sessions, issues } satisfies typeof DeskSnapshot.Type
  })).pipe(
    // The SQLite client would take the write lock for this read and refuse the session writes of the authentication
    // connection. A plain BEGIN is already the default of PostgreSQL.
    Effect.provideService(SqlClient.BeginTransaction, "BEGIN"),
  )
})
