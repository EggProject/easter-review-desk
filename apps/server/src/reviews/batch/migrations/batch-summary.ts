import { BatchSummary } from "@easter-review-desk/contract/domain/batch-summary"
import { Decision } from "@easter-review-desk/contract/domain/decision"
import { fillDecisionLabels, type DecisionLabels } from "@easter-review-desk/contract/domain/decision-labels"
import { UploadMeta } from "@easter-review-desk/contract/http/reviews/requests"
import { FollowResult } from "@easter-review-desk/contract/http/tasks/results"
import { Effect, Schema } from "effect"
import { SqlClient, type Statement } from "effect/sql"
import { isJson, jsonField, jsonObject, jsonParse, jsonText } from "../../../storage/sql/json.ts"
import { readOwnMarkRows } from "../../marks/rows.ts"
import { encodeBatch, summarizeBatch } from "../finish.ts"
import { readFrameResults } from "../results.ts"

const legacyLabels: DecisionLabels = {
  language: "hu", noOption: "Egyik sem",
  batch: { other: "{{ok}} rendben, {{count}} változtatás kell" },
  mark: "{{n}}. jelölés",
}

const decodeRound = Schema.decodeUnknownSync(Schema.Struct({
  decision: Schema.fromJsonString(Decision),
  n: Schema.Int,
  content: Schema.fromJsonString(UploadMeta),
  roundNote: Schema.NullOr(Schema.String),
}))

const decodeTask = Schema.decodeUnknownSync(Schema.Struct({
  taskId: Schema.String,
  result: Schema.fromJsonString(Schema.Unknown),
  batch: Schema.fromJsonString(BatchSummary),
}))
// Validate the parsed value in place so unrelated historical fields survive the update.
const isFollowResult = Schema.is(FollowResult)

function matchesOriginal(decision: Decision, batch: BatchSummary) {
  const { optionLabel, note } = fillDecisionLabels({ ...decision, batch }, legacyLabels)
  return decision.optionLabel === optionLabel && decision.note === note
}

const migrateRounds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const rows = yield* sql`
    SELECT d.decision, i.n, i.content, r.note AS "roundNote"
    FROM follow_decision d JOIN review_intake i ON i.decision_id = d.id
    JOIN review_round r ON r.review_id = i.review_id AND r.n = i.n
    WHERE ${jsonField(sql, sql`i.content`, "kind")} = 'batch'
  `
  for (const row of rows) {
    const { decision, n, content, roundNote } = decodeRound(row)
    const { id, reviewId } = decision
    const results = yield* readFrameResults(reviewId, n)
    // Older uploads can repeat an identifier. Each occurrence shares the result but keeps its own page and width.
    const frameIds = new Set<string>()
    const frames = []
    for (const { id: frameId, page, image } of content.frames ?? []) {
      const result = results.get(frameId)
      if (!result) return yield* Effect.fail(new Error(`Missing archived result for ${id}, frame ${frameId}`))
      frameIds.add(frameId)
      frames.push({ ...result, page, width: image.width })
    }
    if (!frames.length || results.size !== frameIds.size) return yield* Effect.fail(new Error(`Invalid archived results for ${id}`))
    const batch = summarizeBatch(frames, yield* readOwnMarkRows(reviewId, n))
    if (roundNote !== decision.note || !matchesOriginal(decision, batch)) {
      return yield* Effect.fail(new Error(`Inconsistent archived batch decision ${id}`))
    }
    yield* sql`UPDATE review_decision SET batch = ${encodeBatch(batch)}, option_label = '', note = '' WHERE id = ${id}`
    yield* sql`UPDATE review_round SET note = '' WHERE review_id = ${reviewId} AND n = ${n}`
  }
})

const migrateTasks = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const decisionId = jsonField(sql, jsonField(sql, sql`t.result`, "decision"), "id")
  const rows = yield* sql`
    SELECT t.task_id AS "taskId", t.result, d.batch FROM follow_task t
    JOIN review_decision d ON d.id = ${decisionId}
    WHERE t.status = 'completed' AND d.batch IS NOT NULL
  `
  for (const row of rows) {
    const { taskId, result, batch } = decodeTask(row)
    if (!isFollowResult(result) || result.status !== "decided" || !matchesOriginal(result.decision, batch)) {
      return yield* Effect.fail(new Error(`Inconsistent batch decision in task ${taskId}`))
    }
    const decision = { ...result.decision, batch, optionLabel: "", note: "" }
    yield* sql`UPDATE follow_task SET result = ${JSON.stringify({ ...result, decision })} WHERE task_id = ${taskId}`
  }
})

const replaceDecisionView = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const fields: ReadonlyArray<readonly [string, Statement.Fragment]> = [
    ["id", sql`id`], ["reviewId", sql`review_id`], ["reviewTitle", sql`review_title`], ["issueKey", sql`issue_key`],
    ["sessionId", sql`session_id`], ["outcome", sql`outcome`], ["optionLabel", sql`option_label`], ["note", sql`note`],
    ["at", sql`at`],
  ]
  const decision = (members: typeof fields) => sql`CASE WHEN option_id IS NULL THEN ${jsonObject(sql, members)}
    ELSE ${jsonObject(sql, [...members, ["optionId", sql`option_id`]])} END`
  const withBatch = decision([...fields, ["batch", jsonParse(sql, sql`batch`)]])
  yield* sql`DROP VIEW follow_decision`
  yield* sql`
    CREATE VIEW follow_decision AS
    SELECT id, ${jsonText(sql, sql`CASE WHEN batch IS NULL THEN ${decision(fields)} ELSE ${withBatch} END`)} AS decision
    FROM review_decision
  `
})

export const batchSummaryMigration = {
  id: 11,
  name: "batch-summary",
  run: Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* sql`ALTER TABLE review_decision ADD COLUMN batch TEXT CHECK (batch IS NULL OR ${isJson(sql, sql`batch`)})`
    yield* migrateRounds
    yield* migrateTasks
    yield* replaceDecisionView
  }),
}
