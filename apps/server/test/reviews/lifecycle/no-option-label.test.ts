import { noOptionLabel } from "@easter-review-desk/domain-schemas/decision"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { hasColumn } from "@easter-review-desk/storage/sql-columns"
import { sampleFacts, seedRound, withStore } from "./fixtures.ts"

const throughTen = migrations.slice(0, 10)
const at = "2026-01-03T00:00:00.000Z"
const oldLabel = "Egyik sem"
const cases = [
  { id: "D-0001", label: oldLabel, option: null },
  { id: "D-0002", label: "", option: null },
  { id: "D-0003", label: oldLabel, option: "neither" },
  { id: "D-0004", label: "Saját elutasítás", option: null },
  { id: "D-0005", label: "2 rendben, 0 változtatás kell", option: null },
]

const storedObject = Schema.Record(Schema.String, Schema.Unknown)
const decodedTask = (task: Readonly<Record<string, unknown>> | undefined) => {
  const result = Schema.decodeUnknownSync(Schema.fromJsonString(storedObject))(task?.result)
  const decision = Schema.decodeUnknownSync(storedObject)(result.decision)
  return { ...task, result: { ...result, decision } }
}

const seed = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  for (const { id, label, option } of cases) {
    const batch = id === "D-0005"
    const reviewId = "review-" + id
    const outcome = batch ? "accepted" : "rejected"
    const note = batch ? "" : "Try again."
    yield* seedRound(reviewId, 1, {
      ...sampleFacts, kind: batch ? "batch" : "single",
      options: option === null ? [] : [{ id: option, label }],
    })
    yield* sql`INSERT INTO review_comment (review_id, n, author, text, at)
      VALUES (${reviewId}, 1, 'user', 'Keep this comment.', ${at})`
    yield* sql`INSERT INTO follow_task (task_id, review_id, n, title, created_at, last_updated_at)
      VALUES (${reviewId + ":1"}, ${reviewId}, 1, ${sampleFacts.title}, ${at}, ${at})`
    yield* sql`UPDATE review_round SET outcome = ${outcome}, note = ${note} WHERE review_id = ${reviewId}`
    yield* sql`INSERT INTO review_decision
      (id, review_id, review_title, issue_key, session_id, outcome, option_id, option_label, note, at)
      VALUES (${id}, ${reviewId}, ${sampleFacts.title}, ${sampleFacts.issueKey}, ${sampleFacts.sessionId},
        ${outcome}, ${option}, ${label}, ${note}, ${at})`
  }
  // Other historical JSON members must survive even if the current contract omits them.
  const [closed] = yield* sql`SELECT result FROM follow_task WHERE task_id = 'review-D-0001:1'`
  const { result } = decodedTask(closed)
  const historical = { ...result, extra: "retained", decision: { ...result.decision, extra: 42 } }
  yield* sql`UPDATE follow_task SET result = ${JSON.stringify(historical)} WHERE task_id = 'review-D-0001:1'`
})

const snapshot = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return {
    decisions: yield* sql`SELECT * FROM review_decision ORDER BY id`,
    tasks: yield* sql`SELECT * FROM follow_task ORDER BY task_id`,
    history: yield* sql`SELECT migration_id, name FROM effect_sql_migrations WHERE migration_id >= 10`,
  }
})

it.effect("upgrades only the original no-option label and its completed task once at migration 10", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const upgraded = yield* withStore(folder, Effect.gen(function* () {
      yield* migrate(migrations.slice(0, 9))
      yield* seed
      const before = yield* snapshot
      expect(before.history).toStrictEqual([])
      expect(before.decisions).toMatchObject(cases.map(({ id, label }) => ({ id, option_label: label })))
      expect(before.tasks).toMatchObject(cases.map(({ id }) => ({ task_id: "review-" + id + ":1", status: "completed" })))
      const original = decodedTask(before.tasks[0])
      expect(original.result).toMatchObject({
        status: "decided", extra: "retained", decision: { optionLabel: oldLabel, extra: 42 },
      })
      expect(yield* migrate(throughTen)).toStrictEqual([[10, "no-option-label"]])
      expect(yield* hasColumn("review_decision", "batch")).toBe(false)
      const after = yield* snapshot
      expect(after.history).toStrictEqual([{ migration_id: 10, name: "no-option-label" }])
      expect(after.decisions).toStrictEqual([
        { ...before.decisions[0], option_label: noOptionLabel }, ...before.decisions.slice(1),
      ])
      expect(after.tasks.slice(1)).toStrictEqual(before.tasks.slice(1))
      const { result } = original
      expect(decodedTask(after.tasks[0])).toStrictEqual({
        ...original, result: { ...result, decision: { ...result.decision, optionLabel: noOptionLabel } },
      })
      return after
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* migrate(throughTen)).toStrictEqual([])
      expect(yield* snapshot).toStrictEqual(upgraded)
    }))
  }))
