import { BatchSummary } from "@easter-review-desk/domain-schemas/batch-summary"
import { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { FollowResult } from "@easter-review-desk/http-contract/tasks/results"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { invalidHistory } from "./history.ts"
import type { ReleasedMigration } from "./release.ts"

const readContent = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Struct({
  kind: Schema.optional(Schema.String),
  markers: Schema.optional(Schema.Array(Schema.Struct({
    x: Schema.Number, y: Schema.Number, w: Schema.Number, h: Schema.Number, anchor: Schema.optional(Schema.Unknown),
  }))),
})))
const readBatch = Schema.decodeUnknownEffect(Schema.Struct({
  id: Schema.String, review: Schema.String, n: Schema.Int, content: Schema.fromJsonString(UploadMeta),
  batch: Schema.fromJsonString(BatchSummary), label: Schema.Literal(""), note: Schema.Literal(""), round: Schema.Literal(""),
}))
const readResult = Schema.decodeUnknownEffect(Schema.fromJsonString(FollowResult))
const sameBatch = Schema.toEquivalence(BatchSummary)
const oldLabel = "Egyik sem"

// Read JSON text with the same decoder as the migrations. PostgreSQL's JSON operators
// reject escaped NUL and unpaired surrogates even in unrelated fields of a valid document.
const validateRounds = Effect.fnUntraced(function* (step: ReleasedMigration | undefined, checkMarks: boolean, legacy: boolean) {
  const invalid = () => invalidHistory("Invalid batch summary after migration 11", 11)
  if (step && !step.restore) return yield* invalid()
  const sql = yield* SqlClient.SqlClient
  const summaries = new Map<string, BatchSummary>()
  // A legacy server could accept an explicit zero area after step 12. Require
  // its exact UTC upload format and compare timestamps at PostgreSQL precision.
  const laterUpload = legacy && checkMarks ? sql`CASE WHEN pg_input_is_valid(r.at, 'timestamptz') THEN
    to_char(r.at::timestamptz AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') = r.at
    AND r.at::timestamptz > (SELECT created_at FROM effect_sql_migrations WHERE migration_id = 12)
    END` : sql`false`
  const rows = yield* sql`SELECT ${laterUpload} AS later, d.id, i.review_id AS review, i.n, i.content, d.batch,
      d.option_label AS label, d.note, r.note AS round
    FROM review_intake i LEFT JOIN review_decision d ON i.decision_id = d.id
    JOIN review_round r ON r.review_id = i.review_id AND r.n = i.n`
  for (const row of rows) {
    const { kind, markers } = yield* readContent(row.content).pipe(
      Effect.mapError(() => invalidHistory("Malformed review content", checkMarks ? 12 : 11)),
    )
    if (checkMarks && row.later !== true && markers?.some(mark =>
      mark.anchor !== undefined && mark.x === 0 && mark.y === 0 && mark.w === 0 && mark.h === 0)) {
      return yield* invalidHistory("Unconverted element mark after migration 12", 12)
    }
    if (!step?.restore || row.id === null || (kind !== "batch" && row.batch === null)) continue
    const { id, review, n, content, batch } = yield* readBatch(row).pipe(Effect.mapError(invalid))
    const expected = yield* step.restore(id, review, n, content).pipe(
      Effect.mapError(invalid), Effect.catchDefect(() => Effect.fail(invalid())),
    )
    if (!sameBatch(batch, expected)) return yield* invalid()
    summaries.set(id, batch)
  }
  return summaries
})

export const validateData = Effect.fnUntraced(function* (steps: readonly ReleasedMigration[], legacy: boolean) {
  const sql = yield* SqlClient.SqlClient
  if (steps.some(step => step.id === 8) && (yield* sql`SELECT 1 FROM follow_task
      WHERE last_updated_at IS NULL OR last_updated_at = '' LIMIT 1`).length) {
    return yield* invalidHistory("Missing task update time after migration 8", 8)
  }
  if (steps.some(step => step.id === 15) && (yield* sql`SELECT 1 FROM "user" WHERE theme = 'klasszikus' LIMIT 1`).length) {
    return yield* invalidHistory("Unconverted account theme after migration 15", 15)
  }
  const checkLabels = steps.some(step => step.id === 10)
  const batchStep = steps.find(step => step.id === 11)
  const checkMarks = steps.some(step => step.id === 12)
  const stale = () => invalidHistory("Unconverted rejection label after migration 10", 10)
  if (checkLabels && (yield* sql`SELECT 1 FROM review_decision WHERE outcome = 'rejected'
      AND option_id IS NULL AND option_label = ${oldLabel} LIMIT 1`).length) return yield* stale()
  const summaries = batchStep || checkMarks ? yield* validateRounds(batchStep, checkMarks, legacy) : undefined
  if (!checkLabels && !batchStep) return
  for (const row of yield* sql`SELECT result FROM follow_task WHERE result IS NOT NULL`) {
    const result = yield* readResult(row.result).pipe(Effect.mapError(() => invalidHistory("Malformed task result", checkLabels ? 10 : 11)))
    if (result.status !== "decided") continue
    const { id, outcome, optionId, optionLabel, note, batch } = result.decision
    if (checkLabels && outcome === "rejected" && optionId === undefined && optionLabel === oldLabel) return yield* stale()
    const expected = summaries?.get(id)
    if (expected && (!batch || !sameBatch(batch, expected) || optionLabel !== "" || note !== "")) {
      return yield* invalidHistory("Invalid task batch summary after migration 11", 11)
    }
  }
})
