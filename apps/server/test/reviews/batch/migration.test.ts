import type { BatchSummary } from "@easter-review-desk/domain-schemas/batch-summary"
import { FollowResult } from "@easter-review-desk/http-contract/tasks/results"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { follow, readLifecycle, readTask } from "@easter-review-desk/review-operations/review-operations"
import { migrations } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { hasColumn } from "@easter-review-desk/storage/sql-columns"
import { upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import {
  archiveNextRound, archiveOriginal, archiveOtherDecisions, archiveRepeatedFrames, clearedBatch, migrateThroughTen, originalBatch,
} from "./archived.ts"
import { webBatch } from "./http.ts"
import { decodeDecision, patchFrame, send } from "./requests.ts"
import { batchUpload, repeatedSummary } from "./samples.ts"
import { snapshot } from "./snapshot.ts"
import { inHistoricalBatchStore, openBatchStore, openHistoricalBatchStore } from "./store.ts"

const decodeResult = Schema.decodeUnknownSync(Schema.fromJsonString(FollowResult))
const readResult = Schema.decodeUnknownSync(Schema.Struct({ result: Schema.String }))

const afterTen = [
  { migration_id: 11, name: "batch-summary" }, { migration_id: 12, name: "whole-element-marks" },
  { migration_id: 13, name: "better-auth" }, { migration_id: 14, name: "login-attempts" },
  { migration_id: 15, name: "eggproject-theme" }, { migration_id: 16, name: "extension-connection" },
]

const stored = Effect.fnUntraced(function* (folder: string) {
  const sql = yield* SqlClient.SqlClient
  return {
    ...yield* snapshot(folder),
    tasks: yield* sql`SELECT * FROM follow_task ORDER BY task_id`,
    history: yield* sql`SELECT migration_id, name FROM effect_sql_migrations ORDER BY migration_id`,
  }
})

function updatedTask(row: unknown, batch: BatchSummary) {
  const result = decodeResult(readResult(row).result)
  if (result.status !== "decided") throw new Error("Missing historical decision")
  const decision = { ...result.decision, optionLabel: "", note: "", batch }
  return JSON.stringify({ ...result, decision })
}

it.effect("upgrades two batches from migration ten, preserves ordinary decisions and runs once across restart", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const before = yield* openHistoricalBatchStore(folder, Effect.gen(function* () {
      yield* migrateThroughTen
      expect(yield* hasColumn("review_decision", "batch")).toBe(false)
      yield* archiveOriginal
      yield* archiveOtherDecisions
      return yield* stored(folder)
    }))
    expect(before.history.at(-1)).toStrictEqual({ migration_id: 10, name: "no-option-label" })
    expect(before.decisions).toHaveLength(5)
    expect(before.tasks).toHaveLength(5)
    const [original, clear, ...ordinary] = before.decisions
    const [round, ...remainingRounds] = before.rounds
    const [first, second, ...remainingTasks] = before.tasks
    const after = yield* openBatchStore(folder, Effect.gen(function* () {
      expect(yield* stored(folder)).toStrictEqual({
        ...before,
        history: [...before.history, ...afterTen],
        decisions: [
          { ...original, option_label: "", note: "", batch: JSON.stringify(originalBatch) },
          { ...clear, option_label: "", note: "", batch: JSON.stringify(clearedBatch) },
          ...ordinary.map(row => ({ ...row, batch: null })),
        ],
        rounds: [{ ...round, note: "" }, ...remainingRounds],
        tasks: [
          { ...first, result: updatedTask(first, originalBatch) },
          { ...second, result: updatedTask(second, clearedBatch) },
          ...remainingTasks,
        ],
      })
      const sql = yield* SqlClient.SqlClient
      expect((yield* Effect.exit(sql`UPDATE review_decision SET batch = 'not JSON' WHERE id = 'D-0003'`))._tag).toBe("Failure")
      const request = yield* webBatch(folder)
      const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), "after migration")
      const task = yield* follow(reviewId)
      if (!("taskId" in task)) throw new Error("Expected an open follow task")
      const text = "rendben, változtatás kell, jelölés: {{count}}, {{n}}"
      yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: text })
      const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
      expect(decision.batch).toStrictEqual({ ok: 0, change: 1, notes: [{ page: "Admin page 1", width: 1280, text }] })
      const completed = yield* readTask(task.taskId)
      if (completed.status !== "completed") throw new Error("Expected a completed follow task")
      expect(completed.result).toStrictEqual({ status: "decided", comments: [], decision })
      return yield* stored(folder)
    }))
    yield* openBatchStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations)).toStrictEqual([])
      expect(yield* stored(folder)).toStrictEqual(after)
    }))
  })))

it.effect("reuses each archived result for every occurrence in upload order without changing the source rows", () =>
  inHistoricalBatchStore(folder => Effect.gen(function* () {
    yield* migrateThroughTen
    yield* archiveRepeatedFrames
    const before = yield* stored(folder)
    expect(before.results).toHaveLength(2)
    yield* migrate(migrations)
    expect(yield* stored(folder)).toStrictEqual({
      ...before,
      history: [...before.history, ...afterTen],
      decisions: [{ ...before.decisions[0], option_label: "", note: "", batch: JSON.stringify(repeatedSummary) }],
      rounds: [{ ...before.rounds[0], note: "" }],
      tasks: [{ ...before.tasks[0], result: updatedTask(before.tasks[0], repeatedSummary) }],
    })
  })))

const expectRollback = Effect.fnUntraced(function* (folder: string, message: string) {
  const sql = yield* SqlClient.SqlClient
  const before = yield* stored(folder)
  const error = yield* Effect.flip(migrate(migrations))
  expect(error).toMatchObject({ _tag: "MigrationError", kind: "Failed", cause: { message } })
  expect(yield* hasColumn("review_decision", "batch")).toBe(false)
  expect(yield* stored(folder)).toStrictEqual(before)
  expect(yield* sql`SELECT name FROM effect_sql_migrations WHERE migration_id = 11`).toStrictEqual([])
})

for (const defect of ["missing shared result", "extra result matching the frame count"]) {
  it.effect(`rolls back repeated frame identifiers with an invalid result set: ${defect}`, () =>
    inHistoricalBatchStore(folder => Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* migrateThroughTen
      yield* archiveRepeatedFrames
      const missing = defect === "missing shared result"
      if (missing) {
        yield* sql`DELETE FROM review_frame_result WHERE frame_id = 'frame-01'`
      } else {
        yield* sql`INSERT INTO review_frame_result (review_id, round, frame_id, verdict) VALUES ('repeated', 1, 'extra', 'ok')`
      }
      yield* expectRollback(folder, missing ? "Missing archived result for D-0001, frame frame-01" : "Invalid archived results for D-0001")
    })))
}

it.effect("uses each archived round's own frame order, comments and numbered user marks", () =>
  inHistoricalBatchStore(() => Effect.gen(function* () {
    yield* migrateThroughTen
    yield* archiveOriginal
    yield* archiveNextRound
    yield* migrate(migrations)
    const history = yield* readLifecycle("batch")
    const expected = [originalBatch, {
      ok: 1, change: 1, notes: [
        { page: "Admin page 1", width: 1280, text: "Másik kör." },
        { page: "Admin page 1", width: 1280, mark: 4, text: "Új." },
        { page: "Admin page 1", width: 1280, mark: 5, text: "Utolsó." },
      ],
    }]
    expect(history.decisions.map(decision => decision.batch)).toStrictEqual(expected)
    expect(history.rounds.map(round => round.batch)).toStrictEqual(expected)
    for (const [index, decision] of history.decisions.entries()) {
      const completed = yield* readTask("batch:" + String(index + 1))
      if (completed.status !== "completed") throw new Error("Expected a completed follow task")
      expect(completed.result).toStrictEqual({ status: "decided", comments: history.comments, decision })
    }
  })))

for (const field of [
  "option label", "decision note", "round note", "task option label", "task note",
  "missing frame", "extra frame", "incorrect verdict",
]) {
  it.effect(`rolls back migration eleven for an inconsistent ${field}`, () =>
    inHistoricalBatchStore(folder => Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* migrateThroughTen
      yield* archiveOriginal
      yield* archiveNextRound
      switch (field) {
        case "option label":
          yield* sql`UPDATE review_decision SET option_label = 'invalid' WHERE id = 'D-0002'`
          break
        case "decision note":
          yield* sql`UPDATE review_decision SET note = 'invalid' WHERE id = 'D-0002'`
          break
        case "round note":
          yield* sql`UPDATE review_round SET note = 'invalid' WHERE review_id = 'batch' AND n = 2`
          break
        case "task option label":
        case "task note": {
          const [row] = yield* sql`SELECT result FROM follow_task WHERE task_id = 'batch:2'`
          const result = decodeResult(readResult(row).result)
          if (result.status !== "decided") throw new Error("Expected a historical decision")
          const key = field === "task note" ? "note" : "optionLabel"
          const decision = { ...result.decision, [key]: "invalid" }
          yield* sql`UPDATE follow_task SET result = ${JSON.stringify({ ...result, decision })} WHERE task_id = 'batch:2'`
          break
        }
        case "missing frame":
          yield* sql`DELETE FROM review_frame_result WHERE round = 2 AND frame_id = 'frame-02'`
          break
        case "extra frame":
          yield* sql`INSERT INTO review_frame_result (review_id, round, frame_id, verdict) VALUES ('batch', 2, 'extra', 'ok')`
          break
        case "incorrect verdict":
          yield* sql`UPDATE review_frame_result SET verdict = 'change', note = 'invalid' WHERE round = 2 AND frame_id = 'frame-02'`
          break
      }
      const message = field === "missing frame" ? "Missing archived result for D-0002, frame frame-02"
        : field === "extra frame" ? "Invalid archived results for D-0002"
        : field.startsWith("task ") ? "Inconsistent batch decision in task batch:2"
        : "Inconsistent archived batch decision D-0002"
      yield* expectRollback(folder, message)
    })))
}
