import { config } from "../../src/settings.ts"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { CommentResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import recordedEvents from "../../../../packages/contract/test/http/events/samples.json"
import assignments from "../../../../packages/contract/test/http/submissions/samples.json"
import tasks from "../../../../packages/contract/test/http/tasks/samples.json"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { publishAfterCommit } from "@easter-review-desk/event-delivery/event-delivery"
import { decodeDecision, patchFrame, send } from "../reviews/batch/requests.ts"
import { batchUpload, frames } from "../reviews/batch/samples.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { decide, form, json, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { changeMark } from "../reviews/marks/requests.ts"
import { textItem as markItem, textMark } from "../reviews/marks/samples.ts"
import { cartSubmission } from "../submissions/cart.ts"
import { savedRecord, write } from "../submissions/requests.ts"
import { openFrames } from "./frames.ts"
import { openEventHttp } from "./http.ts"

it.effect("streams exactly one saved ID per review, decision, comment, mark and batch commit in order, and none on refusal", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { request, events } = yield* openEventHttp
    const decisionItem = yield* upload(request, form({ ...textItem, title: "Decision sample" }), "decision sample")
    const commentItem = yield* upload(request, form({ ...textItem, title: "Comment sample" }), "comment sample")
    const markTarget = yield* upload(request, form(markItem), "mark sample")
    const batch = yield* upload(request, yield* batchUpload(folder, 2), "batch sample")
    for (const { id } of frames.slice(0, 2)) {
      yield* patchFrame(request, batch.reviewId, id, { verdict: "ok" })
    }
    const next = yield* openFrames(request)
    expect((yield* next).kind, "first SSE frame").toBe("snapshot")

    const created = yield* upload(request, form({ ...textItem, title: "New review" }), "new review")
    expect(yield* next, "frame 2: new review").toMatchObject({
      kind: "review", review: { id: created.reviewId, title: "New review" },
    })
    const decision = yield* decide(request, decisionItem.reviewId, "Record a change.")
    expect(yield* next, "frame 3: decision").toStrictEqual({ kind: "decision", decision })
    const commentResponse = yield* send(request, "POST", `${commentItem.reviewId}/comments`, {
      author: "user", text: "Check the heading.",
    })
    expect(commentResponse.status, "comment write").toBe(200)
    const comment = Schema.decodeUnknownSync(CommentResponse)(yield* json(commentResponse))
    expect(yield* next, "frame 4: comment").toStrictEqual({ kind: "comment", reviewId: commentItem.reviewId, comment })
    const mark = yield* changeMark(request, "POST", `${markTarget.reviewId}/markers`, textMark)
    expect(yield* next, "frame 5: mark").toStrictEqual({ kind: "mark", reviewId: markTarget.reviewId, mark })
    const finish = `${batch.reviewId}/frames/finish`
    const batchDecision = yield* decodeDecision(yield* send(request, "POST", finish))
    expect(yield* next, "frame 6: batch decision").toStrictEqual({ kind: "decision", decision: batchDecision })
    const refused = yield* send(request, "POST", finish)
    expect(refused.status, "second batch finish").toBe(409)
    expect(yield* json(refused)).toStrictEqual({ _tag: "Refused", reason: "status" })

    const submission = Schema.decodeUnknownSync(Submission)(tasks.submission)
    const assigned = { ...submission, sessionId: "worker-27", issueKey: "SHOP-1" }
    const publish = (record: Submission) => publishAfterCommit(Effect.succeed(record), (saved) =>
      Effect.succeed({ kind: "submission", submission: saved })).pipe(Effect.provideService(LiveEvents, events))

    yield* publish(submission)
    expect(yield* next, "frame 7: submission immediately after the refused write").toStrictEqual(
      recordedEvents.find(({ kind }) => kind === "submission"),
    )
    yield* publish(assigned)
    expect(yield* next, "frame 8: assignment with both saved targets").toStrictEqual({
      kind: "submission", submission: assignments.find(({ sessionId, issueKey }) => sessionId && issueKey),
    })
  })))

it.effect("publishes overlapping decision requests in transaction order to both open streams", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const firstItem = yield* upload(request, form({ ...textItem, title: "First concurrent review" }), "first item")
    const secondItem = yield* upload(request, form({ ...textItem, title: "Second concurrent review" }), "second item")
    const first = yield* openFrames(request)
    const second = yield* openFrames(request)
    expect((yield* first).kind, "first consumer opening frame").toBe("snapshot")
    expect((yield* second).kind, "second consumer opening frame").toBe("snapshot")

    const saved = yield* Effect.all([
      decide(request, firstItem.reviewId, "First response."),
      decide(request, secondItem.reviewId, "Second response."),
    ], { concurrency: config.tests.pairConcurrency })
    const ordered = saved.toSorted((a, b) => a.id.localeCompare(b.id))
    expect(ordered.map(({ id }) => id), "IDs allocated inside the write transactions").toStrictEqual(["D-0001", "D-0002"])
    for (const decision of ordered) {
      expect(yield* first, `first consumer: ${decision.id}`).toStrictEqual({ kind: "decision", decision })
      expect(yield* second, `second consumer: ${decision.id}`).toStrictEqual({ kind: "decision", decision })
    }
  })))

it.effect("streams submission creation and reassignment readably in commit order", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const next = yield* openFrames(request)
    expect((yield* next).kind, "first SSE frame").toBe("snapshot")
    const sample = yield* Effect.promise(cartSubmission)
    const created = yield* savedRecord(yield* write(request, "POST", "", sample))
    expect(yield* next, "frame 2: submission").toStrictEqual({ kind: "submission", submission: created })
    const createdSnapshot = yield* Effect.scoped(Effect.flatMap(openFrames(request), (first) => first))
    expect(createdSnapshot).toMatchObject({ kind: "snapshot", state: { submissions: [created] } })
    const target = { sessionId: "worker-27", issueKey: "SHOP-101" }
    const assigned = yield* savedRecord(yield* write(request, "PATCH", `${created.id}/assignment`, target))
    expect(assigned).toStrictEqual({ ...created, ...target })
    expect(yield* next, "frame 3: reassignment").toStrictEqual({ kind: "submission", submission: assigned })
    const assignedSnapshot = yield* Effect.scoped(Effect.flatMap(openFrames(request), (first) => first))
    expect(assignedSnapshot).toMatchObject({ kind: "snapshot", state: { submissions: [assigned] } })
  })))

it.effect("emits no event for a rolled back write and keeps the next commit in order", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request, events } = yield* openEventHttp
    const sql = yield* SqlClient.SqlClient
    const next = yield* openFrames(request)
    expect((yield* next).kind, "first SSE frame").toBe("snapshot")
    const failure = yield* Effect.flip(publishAfterCommit(
      sql.withTransaction(Effect.andThen(sql`INSERT INTO session (id) VALUES ('rolled-back')`, Effect.fail("rollback"))),
      () => Effect.succeed({ kind: "preferences" as const }),
    ).pipe(Effect.provideService(LiveEvents, events)))
    expect(failure).toBe("rollback")
    expect(yield* sql`SELECT id FROM session WHERE id = 'rolled-back'`).toStrictEqual([])
    const saved = yield* savedRecord(yield* write(request, "POST", "", yield* Effect.promise(cartSubmission)))
    expect(yield* next, "frame 2: only the committed write").toStrictEqual({ kind: "submission", submission: saved })
  })))
