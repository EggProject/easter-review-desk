import { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { config } from "../../../src/config.ts"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { base, upload, json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { changeMark } from "../marks/requests.ts"
import { readBatchDecision } from "../../../src/reviews/batch/read-decision.ts"
import { migrations } from "../../../src/runtime/migrations.ts"
import { migrate } from "../../../src/storage/migrator.ts"
import { follow } from "../../../src/tasks/follow.ts"
import { readTask } from "../../../src/tasks/read.ts"
import { webBatch } from "./http.ts"
import { decodeDecision, patchFrame, send } from "./requests.ts"
import { agentMark, batchUpload, firstNote, frames, ownMark, repeatedFrames, repeatedSummary, secondNote } from "./samples.ts"
import { readFixtureState } from "./state.ts"
import { inBatchStore, openBatchStore, openHistoricalBatchStore } from "./store.ts"
import { storedDatabase } from "../../storage/test-store.ts"

it.effect("runs all five migrations on an empty disk store and records one decision with frame-01 and frame-02 changed and frame-03 through frame-26 ok", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const saved = yield* openHistoricalBatchStore(folder, saveDecision(folder))
    expect(yield* openBatchStore(folder, readBatchDecision(saved.id))).toStrictEqual(saved)
  }))

const saveDecision = (folder: string) => Effect.gen(function* () {
  yield* TestClock.setTime(Date.UTC(2026, 0, 3))
  const sql = yield* SqlClient.SqlClient
  const fs = yield* FileSystem.FileSystem
  const database = storedDatabase(folder)
  expect((yield* fs.stat(database.path)).type).toBe(database.type)
  expect(yield* sql`SELECT name FROM effect_sql_migrations ORDER BY migration_id`).toStrictEqual([
    { name: "review" }, { name: "lifecycle" }, { name: "intake" }, { name: "marks" }, { name: "batch" },
  ])
  expect(yield* sql`SELECT id FROM review_identity`).toStrictEqual([])
  expect(yield* sql`SELECT * FROM review_frame_result`).toStrictEqual([])
  expect(yield* sql`SELECT id FROM review_decision`).toStrictEqual([])
  yield* migrate(migrations)

  const request = yield* webBatch(folder)
  const { reviewId } = yield* upload(request, yield* batchUpload(folder), "26 pictures")
  const own = yield* changeMark(request, "POST", `${reviewId}/markers`, ownMark)
  yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: ` ${firstNote}\t` })
  yield* patchFrame(request, reviewId, "frame-02", { verdict: "change", note: secondNote })
  for (const { id } of frames.slice(2)) yield* patchFrame(request, reviewId, id, { verdict: "ok" })
  const task = yield* follow(reviewId)
  if (!("taskId" in task)) throw new Error("Expected an open follow task")
  const finish = `${reviewId}/frames/finish`
  const responses = yield* Effect.all([send(request, "POST", finish), send(request, "POST", finish)], { concurrency: config.tests.pairConcurrency })
  const [closed, refused] = responses.sort((a, b) => a.status - b.status)
  expect([closed.status, refused.status], "concurrent finish requests").toStrictEqual([200, 409])
  expect(yield* json(refused)).toStrictEqual({ _tag: "Refused", reason: "status" })
  const decision = yield* decodeDecision(closed)
  const batch = {
    ok: 24, change: 2,
    notes: [
      { page: "Admin page 1", width: 1280, text: firstNote },
      { page: "Admin page 1", width: 1280, mark: own.n, text: own.note },
      { page: "Admin page 1", width: 390, text: secondNote },
    ],
  }
  expect(decision).toStrictEqual({
    id: "D-0001", reviewId, reviewTitle: base.title, issueKey: base.issueKey, sessionId: base.sessionId,
    outcome: "accepted-with-changes", optionLabel: "", note: "", batch,
    at: "2026-01-03T00:00:00.000Z",
  })
  const result = { status: "decided", comments: [], decision }
  const completed = yield* readTask(task.taskId)
  if (completed.status !== "completed") throw new Error("Expected the decision to complete the follow task")
  expect(completed.result).toStrictEqual(result)
  expect(yield* follow(reviewId)).toStrictEqual(result)
  expect(yield* sql`SELECT option_label, note, batch FROM review_decision`).toStrictEqual([
    { option_label: "", note: "", batch: JSON.stringify(batch) },
  ])
  expect(yield* sql`SELECT note FROM review_round`).toStrictEqual([{ note: "" }])
  const recorded = yield* readBatchDecision(decision.id)
  expect(recorded).toBeDefined()
  const expected = [
    { id: "frame-01", verdict: "change", note: firstNote },
    { id: "frame-02", verdict: "change", note: secondNote },
    ...frames.slice(2).map(({ id }) => ({ id, verdict: "ok" })),
  ]
  expect(recorded?.frames).toHaveLength(26)
  for (const [index, frame] of expected.entries()) {
    expect(recorded?.frames[index], `${frame.id}: stored decision verdict and note`).toStrictEqual(frame)
  }
  expect(recorded).toStrictEqual({ ...decision, frames: expected })
  expect(yield* sql`SELECT id FROM review_decision`).toStrictEqual([{ id: decision.id }])
  expect(yield* sql`SELECT * FROM review_frame_result ORDER BY frame_id`).toStrictEqual(
    expected.map((frame) => ({
      review_id: reviewId, round: 1, frame_id: frame.id, verdict: frame.verdict,
      note: "note" in frame ? frame.note : null,
    })),
  )
  const state = yield* readFixtureState(reviewId)
  expect(state.status).toBe("waiting-agent")
  expect(state.rounds).toStrictEqual([{ n: 1, at: decision.at, summary: "", outcome: decision.outcome, note: "", batch }])
  const response = yield* request(`/fixture/state/${reviewId}`)
  expect(response.status).toBe(200)
  expect(yield* json(response)).toStrictEqual(state)
  return { ...decision, frames: expected }
})

it.effect("uses each declared width when multiple frames share a result and a user mark", () =>
  inBatchStore(folder => Effect.gen(function* () {
    const request = yield* webBatch(folder)
    const body = yield* batchUpload(folder, repeatedFrames.length)
    body.set("meta", JSON.stringify({ ...base, kind: "batch", frames: repeatedFrames, markers: [agentMark] }))
    const { reviewId } = yield* upload(request, body, "repeated frame identifier")
    yield* changeMark(request, "POST", `${reviewId}/markers`, ownMark)
    yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: firstNote })
    yield* patchFrame(request, reviewId, "frame-02", { verdict: "change", note: secondNote })
    const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
    expect(decision.batch).toStrictEqual(repeatedSummary)
    const first = { id: "frame-01", verdict: "change", note: firstNote }
    expect(yield* readBatchDecision(decision.id)).toStrictEqual({
      ...decision, frames: [first, { id: "frame-02", verdict: "change", note: secondNote }, first],
    })
  })))

it.effect("keeps the previous upload decision and both rounds in their original frame and owner mark order", () =>
  inBatchStore(folder => Effect.gen(function* () {
    const request = yield* webBatch(folder)
    const { reviewId } = yield* upload(request, yield* batchUpload(folder, 2), "first round")
    const save = (frameId: string, note: string) =>
      changeMark(request, "POST", `${reviewId}/markers`, { ...ownMark, frameId, note })
    const finish = `${reviewId}/frames/finish`
    yield* save("frame-02", "Mobil.")
    yield* save("frame-01", "Asztali.")
    yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: firstNote })
    const original = yield* decodeDecision(yield* send(request, "POST", finish))
    expect(original.batch).toStrictEqual({
      ok: 0, change: 2,
      notes: [
        { page: "Admin page 1", width: 1280, text: firstNote },
        { page: "Admin page 1", width: 1280, mark: 3, text: "Asztali." },
        { page: "Admin page 1", width: 390, mark: 2, text: "Mobil." },
      ],
    })
    const body = yield* batchUpload(folder, 2)
    const meta = Schema.decodeUnknownSync(Schema.fromJsonString(UploadMeta))(body.get("meta"))
    body.set("meta", JSON.stringify({ ...meta, reviewId, frames: meta.frames?.toReversed() }))
    const next = yield* upload(request, body, "second round")
    expect(next.earlierDecisions).toStrictEqual([original])
    yield* save("frame-02", "Új kör.")
    yield* patchFrame(request, reviewId, "frame-01", { verdict: "ok" })
    const updated = yield* decodeDecision(yield* send(request, "POST", finish))
    expect(updated.batch).toStrictEqual({
      ok: 1, change: 1, notes: [{ page: "Admin page 1", width: 390, mark: 4, text: "Új kör." }],
    })
    const state = yield* readFixtureState(reviewId)
    expect(state.rounds.map(round => round.batch)).toStrictEqual([original.batch, updated.batch])
    expect(state.decisions.map(decision => decision?.frames.map(frame => frame.id))).toStrictEqual([
      ["frame-01", "frame-02"], ["frame-02", "frame-01"],
    ])
    expect(state.decisions.map(decision => decision?.batch)).toStrictEqual([original.batch, updated.batch])
  })))
