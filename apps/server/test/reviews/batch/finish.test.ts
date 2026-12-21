import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { config } from "../../../src/config.ts"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { base, upload, json } from "../intake/requests.ts"
import { changeMark } from "../marks/requests.ts"
import { readBatchDecision } from "../../../src/reviews/batch/read-decision.ts"
import { webBatch } from "./http.ts"
import { decodeDecision, patchFrame, send } from "./requests.ts"
import { batchUpload, firstNote, frames, ownMark, secondNote } from "./samples.ts"
import { readFixtureState } from "./state.ts"
import { openBatchStore } from "./store.ts"
import { storedDatabase } from "../../storage/test-store.ts"

it.effect("runs all five migrations on an empty disk store and records one decision with frame-01 and frame-02 changed and frame-03 through frame-26 ok", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const saved = yield* openBatchStore(folder, saveDecision(folder))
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

  const request = yield* webBatch(folder)
  const { reviewId } = yield* upload(request, yield* batchUpload(folder), "26 pictures")
  const own = yield* changeMark(request, "POST", `${reviewId}/markers`, ownMark)
  yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: ` ${firstNote}\t` })
  yield* patchFrame(request, reviewId, "frame-02", { verdict: "change", note: secondNote })
  for (const { id } of frames.slice(2)) yield* patchFrame(request, reviewId, id, { verdict: "ok" })
  const finish = `${reviewId}/frames/finish`
  const responses = yield* Effect.all([send(request, "POST", finish), send(request, "POST", finish)], { concurrency: config.tests.pairConcurrency })
  const [closed, refused] = responses.sort((a, b) => a.status - b.status)
  expect([closed.status, refused.status], "concurrent finish requests").toStrictEqual([200, 409])
  expect(yield* json(refused)).toStrictEqual({ _tag: "Refused", reason: "status" })
  const decision = yield* decodeDecision(closed)
  expect(decision).toStrictEqual({
    id: "D-0001", reviewId, reviewTitle: base.title, issueKey: base.issueKey, sessionId: base.sessionId,
    outcome: "accepted-with-changes", optionLabel: "24 rendben, 2 változtatás kell",
    note: `Admin page 1, 1280: ${firstNote}\nAdmin page 1, 1280, ${String(own.n)}. jelölés: ${own.note}\nAdmin page 1, 390: ${secondNote}`,
    at: "2026-01-03T00:00:00.000Z",
  })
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
  expect(state.rounds).toStrictEqual([{ n: 1, at: decision.at, summary: "", outcome: decision.outcome, note: decision.note }])
  const response = yield* request(`/fixture/state/${reviewId}`)
  expect(response.status).toBe(200)
  expect(yield* json(response)).toStrictEqual(state)
  return { ...decision, frames: expected }
})
