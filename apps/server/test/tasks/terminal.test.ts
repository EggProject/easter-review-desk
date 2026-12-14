import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { textItem } from "../reviews/marks/samples.ts"
import { actedAt, answeredAt, expectWorking, later, reviewPath, sentAt, taskClient } from "./client.ts"
import { rows } from "./database.ts"
import { startTaskProcess } from "./process.ts"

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
        sessionId: textItem.sessionId, outcome, optionLabel: "", note, at: answeredAt,
      }
      expect(yield* client.decide(id, answeredAt, note, outcome), outcome).toStrictEqual(decision)
      const result = { status: "decided", comments: [], decision }
      const terminal = { ...task, status: "completed", result }
      expect(yield* client.follow(id, actedAt), `${outcome} immediate`).toStrictEqual(result)
      expect(yield* client.read(task.taskId, actedAt), `${outcome} completed`).toStrictEqual(terminal)
      expect(yield* client.cancel(task.taskId, actedAt), `${outcome} stays completed on cancel`).toStrictEqual(terminal)
      expect(rows(folder, "SELECT task_id FROM follow_task")).toStrictEqual([{ task_id: task.taskId }])
      return terminal
    }))
    const client = taskClient(yield* startTaskProcess(folder))
    expect(yield* client.read(closed.taskId, later), `${outcome} after restart`).toStrictEqual(closed)
  })),
)

it.effect("completes withdrawal with the exact withdrawn result and retains it after a Bun restart", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const id = "r-withdraw"
    const closed = yield* Effect.scoped(Effect.gen(function* () {
      const client = taskClient(yield* startTaskProcess(folder, id))
      yield* client.send(sentAt, id)
      const task = expectWorking(yield* client.follow(id, sentAt), "r-withdraw:1", sentAt, id)
      const reason = "The item was withdrawn."
      expect(yield* client.post(`${reviewPath(id)}/withdrawal`, answeredAt, { reason }), id)
        .toStrictEqual({ reviewId: id, status: "superseded", reason })
      const terminal = { ...task, status: "completed", result: { status: "withdrawn" } }
      expect(yield* client.read(task.taskId, actedAt), id).toStrictEqual(terminal)
      expect(yield* client.follow(id, actedAt), `${id} follow after withdrawal`).toStrictEqual(terminal.result)
      return terminal
    }))
    const client = taskClient(yield* startTaskProcess(folder))
    expect(yield* client.read(closed.taskId, later), `${id} after restart`).toStrictEqual(closed)
  })))
