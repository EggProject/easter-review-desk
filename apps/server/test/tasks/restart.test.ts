import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  acceptedNote, actedAt, answeredAt, expectWorking, followedAt, later, ownerComment, question,
  reply, sentAt, taskClient, working,
} from "./client.ts"
import { startTaskProcess } from "./process.ts"

const branches = ["r-comment", "r-stop", "r-round"] as const
const roundGolden = { status: "waiting-user", comments: [] }
const corrected = "A gomb már elfér."

it.effect.each(branches)("%s retains both exact task IDs and their independent results across a Bun process restart", (id) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const preRestart = yield* Effect.scoped(Effect.gen(function* () {
      const client = taskClient(yield* startTaskProcess(folder, id))
      const upload = yield* client.send(sentAt, id)
      expect(upload, `${id} first intake`).toMatchObject({ reviewId: id, round: 1 })
      const first = expectWorking(yield* client.follow(id, sentAt), `${id}:1`, sentAt, id)

      const golden = id === "r-comment"
        ? { ...first, status: "completed", lastUpdatedAt: answeredAt, result: { status: "waiting-user", comments: [ownerComment(id)] } }
        : id === "r-stop"
          ? { ...first, status: "cancelled", lastUpdatedAt: answeredAt, result: { status: "stopped" } }
          : { ...first, status: "completed", lastUpdatedAt: actedAt, result: roundGolden }
      switch (id) {
        case "r-comment":
          expect(yield* client.comment(id, "user", question, answeredAt), id).toStrictEqual(ownerComment(id))
          expect(yield* client.read(first.taskId, answeredAt), `${id} before agent reply`).toStrictEqual(golden)
          expect(yield* client.comment(id, "agent", reply, actedAt), id)
            .toStrictEqual({ id: "c-r-comment-2", author: "agent", text: reply, at: actedAt })
          break
        case "r-stop":
          expect(yield* client.cancel(first.taskId, answeredAt), id).toStrictEqual(golden)
          yield* client.expectCancelConflict(first.taskId, actedAt)
          expect(yield* client.read(first.taskId, actedAt), `${id} after refused retry`).toStrictEqual(golden)
          expect(yield* client.review(id, actedAt), `${id} still waiting`).toMatchObject({ id, status: "waiting-user" })
          break
        case "r-round": {
          expect(yield* client.send(actedAt, id, corrected), `${id} repair intake`).toMatchObject({ reviewId: id, round: 2, summary: corrected })
          const snapshot = yield* client.review(id, actedAt)
          expect(snapshot, `${id} saved round and result`).toMatchObject({
            id, ...roundGolden, rounds: [{ n: 1 }, { n: 2, summary: corrected }],
          })
          expect(snapshot, `${id} unanswered snapshot`).not.toHaveProperty("decision")
          expect(yield* client.read(first.taskId, actedAt), `${id} closes on intake`).toStrictEqual(golden)
          break
        }
      }

      const second = expectWorking(yield* client.follow(id, followedAt), `${id}:2`, followedAt, id)
      expect(second.taskId, `${id} renewed ID`).not.toBe(first.taskId)
      expect(yield* client.read(first.taskId, followedAt), `${id} first before restart`).toStrictEqual(golden)
      expect(yield* client.read(second.taskId, followedAt), `${id} second before restart`)
        .toStrictEqual(working(second.taskId, followedAt))
      return { golden, second }
    }))

    const client = taskClient(yield* startTaskProcess(folder))
    const { golden, second } = preRestart
    expect(yield* client.read(golden.taskId, later), `${id} first after restart`).toStrictEqual(golden)
    expect(yield* client.read(second.taskId, later), `${id} second after restart`).toStrictEqual(second)
    const comments = id === "r-comment" ? [ownerComment(id), {
      id: "c-r-comment-2", author: "agent", text: reply, at: actedAt,
    }] : []
    const decision = yield* client.decide(id, later)
    expect(decision, `${id} accepted decision`).toMatchObject({
      id: "D-0001", reviewId: id, outcome: "accepted", note: acceptedNote, at: later,
    })
    expect(yield* client.review(id, later), `${id} decision linked to current round`)
      .toMatchObject({ decisionId: "D-0001", decision, status: "decided", comments })
    expect(yield* client.read(second.taskId, later), `${id} second completed independently`).toStrictEqual({
      ...second, status: "completed", lastUpdatedAt: later, result: { status: "decided", comments, decision },
    })
    expect(yield* client.read(golden.taskId, later), `${id} old terminal result stays fixed`).toStrictEqual(golden)
  })))
