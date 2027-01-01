import { config } from "../../src/settings.ts"
import { UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { textMark } from "../reviews/marks/samples.ts"
import {
  actedAt, answeredAt, expectWorking, followedAt, later, ownerComment, question, reply, reviewPath, sentAt,
  taskClient, taskPath,
} from "./client.ts"
import { SqlClient } from "effect/sql"
import { withTaskServer } from "./server.ts"

it.effect("OA3 returns the same 10:01 owner comment at 10:02 and 10:03 without saving a task or delivery state", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => withTaskServer(folder, "r-waiting", (origin) =>
    Effect.gen(function* () {
      const client = taskClient(origin)
      const id = "r-waiting"
      yield* client.send(sentAt, id)
      const comment = ownerComment(id)
      expect(yield* client.comment(id, "user", question, answeredAt), "10:01 stored comment").toStrictEqual(comment)
      const snapshot = yield* client.review(id, answeredAt)
      for (const at of [actedAt, followedAt]) {
        expect(yield* client.follow(id, at), at).toStrictEqual({ status: "waiting-user", comments: [comment] })
        expect(yield* client.review(id, at), at).toStrictEqual(snapshot)
        expect(yield* (yield* SqlClient.SqlClient)`SELECT * FROM follow_task`, at).toStrictEqual([])
        expect(yield* (yield* SqlClient.SqlClient)`SELECT * FROM review_comment`, at).toStrictEqual([
          { review_id: id, n: 1, author: "user", text: question, at: answeredAt },
        ])
      }
    })))))

const actions = ["agent comment", "agent mark", "fix"] as const

it.effect.each(actions)("OA3 starts a working follow after a 10:02 %s saved through its real HTTP handler", (action) =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => withTaskServer(folder, "r-action", (origin) =>
    Effect.gen(function* () {
      const client = taskClient(origin)
      const id = "r-action"
      yield* client.send(sentAt, id)
      yield* client.comment(id, "user", question, answeredAt)
      switch (action) {
        case "agent comment":
          expect(yield* client.comment(id, "agent", reply, actedAt), action)
            .toStrictEqual({ id: "c-r-action-2", author: "agent", text: reply, at: actedAt })
          break
        case "agent mark":
          expect(yield* client.post(`${reviewPath(id)}/markers`, actedAt, { ...textMark, author: "agent" }), action)
            .toMatchObject({ author: "agent", passage: textMark.passage, note: textMark.note })
          expect(yield* client.review(id, actedAt), action).toMatchObject({ markers: [{ author: "agent" }] })
          break
        case "fix":
          expect(yield* client.send(actedAt, id, "A gomb már elfér."), action).toMatchObject({ reviewId: id, round: 2 })
          break
      }
      expectWorking(yield* client.follow(id, followedAt), "r-action:1", followedAt, action)
    })))))

it.effect("OA3 requires a strictly newer owner comment and ignores a later owner mark as an agent action", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => withTaskServer(folder, "r-boundary", (origin) =>
    Effect.gen(function* () {
      const client = taskClient(origin)
      const id = "r-boundary"
      yield* client.send(sentAt, id)
      yield* client.comment(id, "agent", reply, answeredAt)
      yield* client.comment(id, "user", question, answeredAt)
      const first = expectWorking(yield* client.follow(id, actedAt), "r-boundary:1", actedAt, "equal time")
      const laterComment = yield* client.comment(id, "user", "Ezt is nézd meg.", followedAt)
      yield* client.post(`${reviewPath(id)}/markers`, later, textMark)
      const result = yield* client.follow(id, later)
      expect(result, "owner mark leaves the owner comment waiting").toMatchObject({
        status: "waiting-user", comments: [expect.anything(), expect.anything(), laterComment],
      })
      const terminal = { ...first, status: "completed", lastUpdatedAt: followedAt, result }
      expect(yield* client.read(first.taskId, later), "equal-time follow closes on later comment").toStrictEqual(terminal)
      yield* client.expectCancelConflict(first.taskId, later)
      expect(yield* client.read(first.taskId, later), "refusal preserves the comment result").toStrictEqual(terminal)
    })))))

it.effect("OA4 r-live gives concurrent callers the same working task and commits exactly one live row", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => withTaskServer(folder, "r-live", (origin) =>
    Effect.gen(function* () {
      const client = taskClient(origin)
      yield* client.send(sentAt, "r-live")
      const [first, second] = yield* Effect.all([
        client.follow("r-live", followedAt), client.follow("r-live", followedAt),
      ], { concurrency: config.tests.fanoutConcurrency })
      expectWorking(first, "r-live:1", followedAt, "r-live first")
      expect(second, "r-live second").toStrictEqual(first)
      expect(yield* (yield* SqlClient.SqlClient)`SELECT task_id, status, created_at, last_updated_at FROM follow_task`, "r-live persisted row")
        .toStrictEqual([{ task_id: "r-live:1", status: "working", created_at: followedAt, last_updated_at: followedAt }])
    })))))

it.effect("reads the random review-derived ID and exact working metadata after reopening the disk store seven hours later", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const saved = yield* withTaskServer(folder, undefined, (origin) => Effect.gen(function* () {
      const client = taskClient(origin)
      const { reviewId } = Schema.decodeUnknownSync(UploadResponse)(yield* client.send(sentAt))
      expect(reviewId).toMatch(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/)
      const task = expectWorking(yield* client.follow(reviewId, followedAt), `${reviewId}:1`, followedAt, "random review")
      expect(yield* (yield* SqlClient.SqlClient)`SELECT task_id, review_id, status, title, created_at, result FROM follow_task`).toStrictEqual([
        { task_id: task.taskId, review_id: reviewId, status: "working", title: task.title, created_at: followedAt, result: null },
      ])
      return { reviewId, task }
    }))
    yield* withTaskServer(folder, undefined, (origin) => Effect.gen(function* () {
      const client = taskClient(origin)
      expect(yield* client.read(saved.task.taskId, later), "random review task after reopen").toStrictEqual(saved.task)
      expect(yield* client.follow(saved.reviewId, later), "resume a previously committed task").toStrictEqual(saved.task)
      yield* client.cancel(saved.task.taskId, later)
      expect(yield* client.review(saved.reviewId, later), "original random review after stop")
        .toMatchObject({ id: saved.reviewId, status: "waiting-user" })
      expectWorking(yield* client.follow(saved.reviewId, later), `${saved.reviewId}:2`, later, "random review renewed")
    }))
  })))

it.effect("rejects missing review and task IDs, an empty follow ID and a cancel without JSON headers", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => withTaskServer(folder, undefined, (origin) =>
    Effect.gen(function* () {
      const client = taskClient(origin)
      const headers = { "content-type": "application/json" }
      for (const [path, init, status] of [
        ["/api/tasks", { method: "POST", headers, body: '{"reviewId":"unknown"}' }, 404],
        ["/api/tasks", { method: "POST", headers, body: '{"reviewId":""}' }, 400],
        [taskPath("unknown"), {}, 404],
        [`${taskPath("unknown")}/cancel`, { method: "POST", headers }, 404],
        [`${taskPath("unknown")}/cancel`, { method: "POST" }, 415],
      ] as const) {
        const method = "method" in init ? init.method : "GET"
        expect((yield* client.request(path, sentAt, init)).status, `${method} ${path}`).toBe(status)
      }
      expect(yield* (yield* SqlClient.SqlClient)`SELECT * FROM follow_task`).toStrictEqual([])
    })))))
