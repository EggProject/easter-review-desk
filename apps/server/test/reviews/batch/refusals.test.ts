import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { form, json, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { changeMark } from "../marks/requests.ts"
import { webBatch } from "./http.ts"
import { decodeDecision, patchFrame, send } from "./requests.ts"
import { batchUpload, ownMark } from "./samples.ts"
import { snapshot } from "./snapshot.ts"
import { inBatchStore } from "./store.ts"

it.effect("refuses missing reviews and frames, invalid verdicts, blank notes, the wrong kind and unfinished batches without writes", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const request = yield* webBatch(folder)
    const { reviewId } = yield* upload(request, yield* batchUpload(folder, 2), "incomplete batch")
    const { reviewId: textId } = yield* upload(request, form(textItem), "ordinary review")
    yield* changeMark(request, "POST", `${reviewId}/markers`, ownMark)
    const before = yield* snapshot(folder)
    for (const [label, method, path, payload, status, reason] of [
      ["missing review for frame result", "PATCH", "missing/frames/frame-01", { verdict: "ok" }, 404],
      ["missing review for close", "POST", "missing/frames/finish", undefined, 404],
      ["missing frame", "PATCH", `${reviewId}/frames/missing`, { verdict: "ok" }, 404],
      ["invalid verdict on frame-01", "PATCH", `${reviewId}/frames/frame-01`, { verdict: "pending" }, 400],
      ["absent change note on frame-01", "PATCH", `${reviewId}/frames/frame-01`, { verdict: "change" }, 409, "note"],
      ["blank change note on frame-01", "PATCH", `${reviewId}/frames/frame-01`, { verdict: "change", note: " \t" }, 409, "note"],
      ["frame result on text review", "PATCH", `${textId}/frames/frame-01`, { verdict: "ok" }, 409, "kind"],
      ["close text review as batch", "POST", `${textId}/frames/finish`, undefined, 409, "kind"],
      ["close with frame-02 unreviewed", "POST", `${reviewId}/frames/finish`, undefined, 409, "unreviewed"],
    ] as const) {
      const response = yield* send(request, method, path, payload)
      expect(response.status, label).toBe(status)
      if (reason !== undefined) expect(yield* json(response), label).toStrictEqual({ _tag: "Refused", reason })
      expect(yield* snapshot(folder), label).toStrictEqual(before)
    }
  })))

it.effect("refuses verdict changes, saving and deleting batch marks, and repeat close after deciding the batch", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const request = yield* webBatch(folder)
    const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), "mark-only batch")
    const own = yield* changeMark(request, "POST", `${reviewId}/markers`, ownMark)
    const close = `${reviewId}/frames/finish`
    const decision = yield* decodeDecision(yield* send(request, "POST", close))
    expect(decision.outcome).toBe("accepted-with-changes")
    expect(decision.optionLabel).toBe("")
    expect(decision.note).toBe("")
    expect(decision.batch).toStrictEqual({
      ok: 0, change: 1, notes: [{ page: "Admin page 1", width: 1280, mark: own.n, text: own.note }],
    })
    const before = yield* snapshot(folder)
    expect(before.results).toStrictEqual([
      { review_id: reviewId, round: 1, frame_id: "frame-01", verdict: "change", note: null },
    ])
    for (const [label, method, path, payload] of [
      ["change verdict on frame-01", "PATCH", `${reviewId}/frames/frame-01`, { verdict: "ok" }],
      ["save mark on frame-01", "POST", `${reviewId}/markers`, ownMark],
      ["delete mark on frame-01", "DELETE", `${reviewId}/markers/${own.id}`, undefined],
      ["repeat close", "POST", close, undefined],
    ] as const) {
      const response = yield* send(request, method, path, payload)
      expect(response.status, label).toBe(409)
      expect(yield* json(response), label).toStrictEqual({ _tag: "Refused", reason: "status" })
      expect(yield* snapshot(folder), label).toStrictEqual(before)
    }
  })))

it.effect("closes a one-frame all-ok batch as accepted with an empty decision note", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const request = yield* webBatch(folder)
    const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), "all-ok batch")
    yield* patchFrame(request, reviewId, "frame-01", { verdict: "ok" })
    const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
    expect(decision).toMatchObject({ outcome: "accepted", optionLabel: "", note: "" })
    expect(decision.batch).toStrictEqual({ ok: 1, change: 0, notes: [] })
  })))
