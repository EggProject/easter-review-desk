import { noOptionLabel } from "@easter-review-desk/domain-schemas/decision"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { textItem } from "../reviews/marks/samples.ts"
import { actedAt, answeredAt, expectWorking, later, reviewPath, sentAt, taskClient } from "./client.ts"
import { SqlClient } from "effect/sql"
import { openBatchStore } from "../reviews/batch/store.ts"
import { startTaskProcess } from "./process.ts"
import { withTaskServer } from "./server.ts"

it.effect.each(["accepted", "accepted-with-changes", "rejected"])(
  "OA3 returns the full %s decision immediately and retains the same completed result after a Bun restart",
  (outcome) => Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const id = "r-decision"
    const closed = yield* Effect.scoped(Effect.gen(function* () {
      const client = taskClient(yield* startTaskProcess(folder, id))
      yield* client.send(sentAt, id)
      const task = expectWorking(yield* client.follow(id, sentAt), "r-decision:1", sentAt, outcome)
      const note = "Ezt választottam."
      const decision = {
        id: "D-0001", reviewId: id, reviewTitle: textItem.title, issueKey: textItem.issueKey,
        sessionId: textItem.sessionId, outcome, optionLabel: outcome === "rejected" ? noOptionLabel : "", note, at: answeredAt,
      }
      expect(yield* client.decide(id, answeredAt, note, outcome), outcome).toStrictEqual(decision)
      const result = { status: "decided", comments: [], decision }
      const terminal = { ...task, status: "completed", lastUpdatedAt: answeredAt, result }
      expect(yield* client.follow(id, actedAt), `${outcome} immediate`).toStrictEqual(result)
      expect(yield* client.read(task.taskId, actedAt), `${outcome} completed`).toStrictEqual(terminal)
      yield* client.expectCancelConflict(task.taskId, actedAt)
      expect(yield* client.read(task.taskId, actedAt), `${outcome} after refused cancel`).toStrictEqual(terminal)
      return terminal
    }))
    yield* openBatchStore(folder, Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      expect(yield* sql`SELECT option_label FROM review_decision`).toStrictEqual([
        { option_label: closed.result.decision.optionLabel },
      ])
      const tasks = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
        task_id: Schema.String, result: Schema.fromJsonString(Schema.Unknown),
      })))
      expect(tasks(yield* sql`SELECT task_id, result FROM follow_task`)).toStrictEqual([
        { task_id: closed.taskId, result: closed.result },
      ])
    }))
    const client = taskClient(yield* startTaskProcess(folder))
    expect(yield* client.read(closed.taskId, later), `${outcome} after restart`).toStrictEqual(closed)
  })),
)

// Owner decision OA3: a saved decision is always returned immediately, also after a withdrawal.
it.effect("returns the saved decision when following a withdrawn waiting-agent review", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => withTaskServer(folder, "r-withdraw", (origin) =>
    Effect.gen(function* () {
      const client = taskClient(origin)
      const id = "r-withdraw"
      yield* client.send(sentAt, id)
      const decision = yield* client.decide(id, answeredAt, "Please revise.", "accepted-with-changes")
      expect(yield* client.review(id, answeredAt)).toMatchObject({ status: "waiting-agent", decision })
      const reason = "The item was withdrawn."
      expect(yield* client.post(`${reviewPath(id)}/withdrawal`, actedAt, { reason }))
        .toStrictEqual({ reviewId: id, status: "superseded", reason })
      expect(yield* client.follow(id, later)).toStrictEqual({ status: "decided", comments: [], decision })
      expect(yield* (yield* SqlClient.SqlClient)`SELECT task_id FROM follow_task`).toStrictEqual([])
    })))))

it.effect("completes withdrawal with the exact withdrawn result and retains it after a Bun restart", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const id = "r-withdraw"
    const closed = yield* Effect.scoped(Effect.gen(function* () {
      const client = taskClient(yield* startTaskProcess(folder, id))
      yield* client.send(sentAt, id)
      const task = expectWorking(yield* client.follow(id, sentAt), "r-withdraw:1", sentAt, id)
      const reason = "The item was withdrawn."
      const withdrawnAt = "2026-01-03T10:01:00.123Z"
      expect(yield* client.post(`${reviewPath(id)}/withdrawal`, withdrawnAt, { reason }), id)
        .toStrictEqual({ reviewId: id, status: "superseded", reason })
      const terminal = { ...task, status: "completed", lastUpdatedAt: withdrawnAt, result: { status: "withdrawn" } }
      expect(yield* client.read(task.taskId, actedAt), id).toStrictEqual(terminal)
      expect(yield* client.follow(id, actedAt), `${id} follow after withdrawal`).toStrictEqual(terminal.result)
      return terminal
    }))
    const ids = yield* openBatchStore(folder, Effect.flatMap(SqlClient.SqlClient, (sql) => sql`SELECT task_id FROM follow_task`))
    expect(ids).toStrictEqual([{ task_id: closed.taskId }])
    const client = taskClient(yield* startTaskProcess(folder))
    expect(yield* client.read(closed.taskId, later), `${id} after restart`).toStrictEqual(closed)
  })))
