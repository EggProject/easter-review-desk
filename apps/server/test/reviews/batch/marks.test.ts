import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readMarks } from "../../../src/reviews/marks/read.ts"
import { migrate } from "../../../src/storage/migrator.ts"
import { tasksMigration } from "../../../src/tasks/migrations/tasks.ts"
import { upload } from "../intake/requests.ts"
import { changeMark, getCapture } from "../marks/requests.ts"
import { webBatch } from "./http.ts"
import { decodeDecision, patchFrame, send } from "./requests.ts"
import { agentMark, batchUpload, firstNote, ownMark } from "./samples.ts"
import { snapshot } from "./snapshot.ts"
import { readFixtureState } from "./state.ts"
import { inBatchStore } from "./store.ts"

const originalAgent = { ...agentMark, id: "agent-1-1", n: 1 }
const frameId = ownMark.frameId

it.effect("saving an agent mark preserves the batch approval, owner note and agent capture through verdict changes", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const request = yield* webBatch(folder)
    const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), frameId)
    const approved = yield* patchFrame(request, reviewId, frameId, { verdict: "ok" })
    yield* migrate([tasksMigration])
    const agent = yield* changeMark(request, "POST", `${reviewId}/markers`, { ...agentMark, kind: "batch" })
    const capture = yield* getCapture(request, agent)
    const readFrame = Effect.map(readFixtureState(reviewId), ({ frames }) => frames.find(({ id }) => id === frameId))
    expect(yield* readFrame).toStrictEqual(approved)
    yield* patchFrame(request, reviewId, frameId, { verdict: "change", note: firstNote })
    expect(yield* readFrame).toStrictEqual({ ...approved, verdict: "change", note: firstNote })
    yield* patchFrame(request, reviewId, frameId, { verdict: "ok" })
    expect(yield* readFrame).toStrictEqual(approved)
    expect((yield* readMarks(reviewId)).at(-1)?.markers).toStrictEqual([originalAgent, agent])
    expect(yield* getCapture(request, agent)).toStrictEqual(capture)
    yield* patchFrame(request, reviewId, frameId, { verdict: "change", note: firstNote })
    const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
    expect(decision.note).toBe(`${approved.page}, ${String(approved.shot.width)}: ${firstNote}`)
  })))

const markedBatch = Effect.fnUntraced(function* (folder: string) {
  const request = yield* webBatch(folder)
  const { reviewId } = yield* upload(request, yield* batchUpload(folder), "approval batch")
  const own = yield* changeMark(request, "POST", `${reviewId}/markers`, ownMark)
  const changed = yield* patchFrame(request, reviewId, frameId, { verdict: "change", note: firstNote })
  expect(changed, frameId).toMatchObject({ id: frameId, verdict: "change", note: firstNote })
  expect((yield* readFixtureState(reviewId)).markers).toStrictEqual([originalAgent, own])
  return { request, reviewId, changed, own }
})

it.effect("confirming frame-01 approval stores ok and clears the own note, marks and captures while preserving the original agent mark", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { request, reviewId, changed, own } = yield* markedBatch(folder)
    const second = yield* changeMark(request, "POST", `${reviewId}/markers`, { ...ownMark, note: "A second own mark." })
    const other = yield* changeMark(request, "POST", `${reviewId}/markers`, { ...ownMark, frameId: "frame-02" })
    const captures = [own, second]
    for (const mark of captures) yield* getCapture(request, mark)
    const ok = yield* patchFrame(request, reviewId, frameId, { verdict: "ok", note: firstNote })
    const expected = { id: frameId, page: changed.page, shot: changed.shot, verdict: "ok" }
    expect(ok, frameId).toStrictEqual(expected)
    const state = yield* readFixtureState(reviewId)
    expect(state.frames.find(({ id }) => id === frameId), frameId).toStrictEqual(expected)
    expect(state.markers).toStrictEqual([originalAgent, other])
    for (const mark of captures) {
      if (mark.picture === undefined) throw new Error(`Missing crop for ${mark.note}`)
      expect((yield* request(mark.picture.src)).status, mark.picture.src).toBe(404)
    }
    yield* getCapture(request, other)
  })))

it.effect("declining frame-01 approval leaves the original change, own note, own marks and agent mark unchanged", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { request, reviewId, changed, own } = yield* markedBatch(folder)
    const before = yield* snapshot(folder)
    yield* patchFrame(request, reviewId, "frame-02", { verdict: "ok" })
    const after = yield* snapshot(folder)
    const state = yield* readFixtureState(reviewId)
    expect(state.frames.find(({ id }) => id === frameId), frameId).toStrictEqual(changed)
    expect(state.frames.find(({ id }) => id === "frame-02"), "frame-02").toMatchObject({ verdict: "ok" })
    expect(state.markers).toStrictEqual([originalAgent, own])
    expect(after).toStrictEqual({
      ...before,
      results: [...before.results, { review_id: reviewId, round: 1, frame_id: "frame-02", verdict: "ok", note: null }],
    })
  })))

it.effect("deleting the last own mark without a note restores frame-01 to unreviewed after two marks superseded its approval", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const request = yield* webBatch(folder)
    const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), frameId)
    const path = `${reviewId}/markers`
    const approved = yield* patchFrame(request, reviewId, frameId, { verdict: "ok" })
    const first = yield* changeMark(request, "POST", path, ownMark)
    const second = yield* changeMark(request, "POST", path, { ...ownMark, note: "Another change." })
    const readFrame = Effect.map(readFixtureState(reviewId), ({ frames }) => frames.find(({ id }) => id === frameId))
    expect(yield* readFrame, frameId).toStrictEqual({ ...approved, verdict: "change" })
    yield* changeMark(request, "DELETE", `${path}/${first.id}`)
    expect(yield* readFrame, frameId).toStrictEqual({ ...approved, verdict: "change" })
    yield* changeMark(request, "DELETE", `${path}/${second.id}`)
    expect(yield* readFrame, frameId).toStrictEqual({ id: frameId, page: approved.page, shot: approved.shot })
    expect((yield* readFixtureState(reviewId)).markers).toStrictEqual([originalAgent])

    const noteOnly = yield* patchFrame(request, reviewId, frameId, { verdict: "change", note: firstNote })
    const withNote = yield* changeMark(request, "POST", path, ownMark)
    yield* changeMark(request, "DELETE", `${path}/${withNote.id}`)
    expect(yield* readFrame, frameId).toStrictEqual(noteOnly)
  })))
