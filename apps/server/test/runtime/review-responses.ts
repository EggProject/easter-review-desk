import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import { Comment } from "@easter-review-desk/domain-schemas/review"
import { MarkerResponse, SnapshotResponse, UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import type { LiveEvent } from "@easter-review-desk/http-contract/events/events"
import { expect } from "@effect/vitest"
import { Effect, Schema, Struct } from "effect"
import { form, json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { textItem, textMark } from "../reviews/marks/samples.ts"
import type { CheckResponse } from "./responses.ts"

const item = "/api/reviews/{reviewId}"
const marker = `${item}/markers/{markerId}`
const decisionBody = { outcome: "accepted-with-changes", note: "Keep both versions." }
const commentBody = { author: "user", text: "Keep the original wording." }
const withdrawal = { reason: "Replaced by a new review." }

export const reviewResponses = Effect.fnUntraced(function* <E, R>(
  check: CheckResponse, next: Effect.Effect<typeof LiveEvent.Type, E, R>, batch: FormData,
) {
  const read = (id: string) => check("GET", item, 200, `/api/reviews/${id}`).pipe(
    Effect.flatMap(json), Effect.map(Schema.decodeUnknownSync(SnapshotResponse)),
  )
  const saved = Effect.fnUntraced(function* (body: FormData) {
    const { reviewId } = Schema.decodeUnknownSync(UploadResponse)(yield* json(yield* check("POST", "/api/reviews", 200, "/api/reviews", body)))
    const review = yield* read(reviewId)
    expect(yield* next).toMatchObject({ kind: "review", review })
    return reviewId
  })
  const prepare = saved(form(textItem))
  const decidedId = yield* prepare
  const commentId = yield* prepare
  const markerId = yield* prepare
  const withdrawId = yield* prepare
  const annotationId = yield* prepare
  const batchId = yield* saved(batch)
  const decide = (id: string, status: number) => check("POST", `${item}/decisions`, status, `/api/reviews/${id}/decisions`, decisionBody)
  const comment = (id: string, status: number) => check("POST", `${item}/comments`, status, `/api/reviews/${id}/comments`, commentBody)
  const withdraw = (id: string, status: number) => check("POST", `${item}/withdrawal`, status, `/api/reviews/${id}/withdrawal`, withdrawal)
  const mark = (id: string, status: number) => check("POST", `${item}/markers`, status, `/api/reviews/${id}/markers`, textMark)
  const annotation = (id: string, status: number, body: unknown) =>
    check("POST", `${item}/annotation`, status, `/api/reviews/${id}/annotation`, body)
  const frame = (id: string, status: number) =>
    check("PATCH", `${item}/frames/{frameId}`, status, `/api/reviews/${id}/frames/frame-01`, { verdict: "ok" })
  const finish = (id: string, status: number) => check("POST", `${item}/frames/finish`, status, `/api/reviews/${id}/frames/finish`)

  const decision = Schema.decodeUnknownSync(Decision)(yield* json(yield* decide(decidedId, 200)))
  expect(yield* next).toStrictEqual({ kind: "decision", decision })
  expect((yield* read(decidedId)).decision).toStrictEqual(decision)
  const posted = Schema.decodeUnknownSync(Comment)(yield* json(yield* comment(commentId, 200)))
  expect(yield* next).toStrictEqual({ kind: "comment", reviewId: commentId, comment: posted })
  expect((yield* read(commentId)).comments).toContainEqual(posted)

  const added = Schema.decodeUnknownSync(MarkerResponse)(yield* json(yield* mark(markerId, 200)))
  expect(yield* next).toStrictEqual({ kind: "mark", reviewId: markerId, mark: added })
  expect((yield* read(markerId)).markers).toContainEqual(added)
  const edit = (method: string, status: number, id = added.id) =>
    check(method, marker, status, `/api/reviews/${markerId}/markers/${id}`, { note: status === 409 ? " " : "Edited." })
  const changed = Schema.decodeUnknownSync(MarkerResponse)(yield* json(yield* edit("PATCH", 200)))
  expect(yield* next).toStrictEqual({ kind: "mark", reviewId: markerId, mark: changed })
  expect((yield* read(markerId)).markers).toContainEqual(changed)
  yield* edit("PATCH", 409)
  yield* edit("DELETE", 200)
  const afterDelete = yield* read(markerId)
  expect(afterDelete.markers).toEqual([])
  expect(yield* next).toMatchObject({ kind: "review", review: afterDelete })

  const annotationInput = { ...Struct.omit(textMark, ["author", "x", "y", "w", "h"]), n: 4 }
  yield* annotation(annotationId, 200, { round: 1, marks: [annotationInput], comment: "Together." })
  expect(yield* next).toMatchObject({ kind: "review", review: yield* read(annotationId) })
  const annotated = yield* read(annotationId)
  const annotationMark = annotated.markers[0]
  if (annotationMark === undefined) throw new Error("Missing the committed annotation mark")
  const annotationDecision = Schema.decodeUnknownSync(Decision)(yield* json(yield* decide(annotationId, 200)))
  expect(yield* next).toStrictEqual({ kind: "decision", decision: annotationDecision })
  yield* withdraw(withdrawId, 200)
  expect(yield* next).toMatchObject({ kind: "review", review: yield* read(withdrawId) })
  const rated = Schema.decodeUnknownSync(Frame)(yield* json(yield* frame(batchId, 200)))
  const afterRating = yield* read(batchId)
  expect(afterRating).toMatchObject({ frames: [rated] })
  expect(yield* next).toMatchObject({ kind: "review", review: afterRating })
  const closed = Schema.decodeUnknownSync(Decision)(yield* json(yield* finish(batchId, 200)))
  expect(yield* next).toStrictEqual({ kind: "decision", decision: closed })
  expect((yield* read(batchId)).decision).toStrictEqual(closed)

  yield* check("GET", item, 404, "/api/reviews/missing")
  yield* check("POST", "/api/reviews", 404, "/api/reviews", form({ ...textItem, reviewId: "missing" }))
  yield* check("POST", "/api/reviews", 400, "/api/reviews", form({ ...textItem, question: 42 }))
  yield* check("POST", "/api/reviews", 422, "/api/reviews", form(
    { ...textItem, kind: "video", src: "missing.mp4" }, ["bad.zip", new Blob(["invalid ZIP"])],
  ))
  yield* decide("missing", 404)
  yield* decide(decidedId, 409)
  yield* comment("missing", 404)
  yield* withdraw("missing", 404)
  yield* withdraw(withdrawId, 409)
  yield* mark("missing", 404)
  yield* mark(withdrawId, 409)
  yield* annotation(annotationId, 400, { round: 1, marks: [{ ...annotationInput, passage: null }] })
  yield* annotation("missing", 404, { round: 1, marks: [annotationInput] })
  yield* annotation(withdrawId, 409, { round: 1, marks: [annotationInput] })
  yield* edit("PATCH", 404, "missing")
  yield* edit("DELETE", 404, "missing")
  yield* check("DELETE", marker, 409, `/api/reviews/${annotationId}/markers/${annotationMark.id}`)
  yield* frame("missing", 404)
  yield* frame(batchId, 409)
  yield* finish("missing", 404)
  yield* finish(batchId, 409)
  return { decidedId, decision, commentId, saveReview: saved }
})
