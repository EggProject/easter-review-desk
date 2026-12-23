import { noOptionLabel } from "@easter-review-desk/contract/domain/decision"
import { FollowResult } from "@easter-review-desk/contract/http/tasks/results"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import type { Migration } from "../../../storage/migrator.ts"

const oldLabel = "Egyik sem"
const isFollowResult = Schema.is(FollowResult)
const decodeTask = Schema.decodeUnknownSync(Schema.Struct({
  id: Schema.String,
  result: Schema.fromJsonString(Schema.Unknown),
}))

const run = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    UPDATE review_decision SET option_label = ${noOptionLabel}
    WHERE outcome = 'rejected' AND option_id IS NULL AND option_label = ${oldLabel}
  `
  const tasks = yield* sql`SELECT task_id AS id, result FROM follow_task WHERE result IS NOT NULL`
  for (const task of tasks) {
    const { id, result } = decodeTask(task)
    // Validate in place so the update preserves historical fields outside the current schema.
    if (!isFollowResult(result)) return yield* Effect.fail(new Error(`Invalid stored result for ${id}`))
    if (!("decision" in result)) continue
    const { decision } = result
    if (decision.outcome !== "rejected" || decision.optionId !== undefined || decision.optionLabel !== oldLabel) continue
    const updated = { ...result, decision: { ...decision, optionLabel: noOptionLabel } }
    yield* sql`UPDATE follow_task SET result = ${JSON.stringify(updated)} WHERE task_id = ${id}`
  }
})

export const noOptionLabelMigration: Migration = { id: 10, name: "no-option-label", run }
