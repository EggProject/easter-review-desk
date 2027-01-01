import { storage } from "../../src/settings.ts"
import type { AssignmentRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { listSubmissions, readSubmission } from "@easter-review-desk/review-operations/submissions"
import { observeCommits } from "../storage/commits.ts"
import { openFrames } from "../events/frames.ts"
import { cartSubmission, cartTargets } from "./cart.ts"
import { openSubmissionHttp } from "./http.ts"
import { savedRecord, write } from "./requests.ts"
import { inSubmissionStore } from "./store.ts"

const expectRefusal = Effect.fnUntraced(function* (response: Response, status: number, body: unknown) {
  expect(response.status).toBe(status)
  expect(yield* Effect.promise(() => response.json())).toStrictEqual(body)
})

it.effect("observes the submission after commit and never during the write or after rollback", () =>
  inSubmissionStore(() => Effect.scoped(Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const committed = yield* observeCommits("submission")
    const insert = sql`
      INSERT INTO submission (id, page_url, page_title, sent_at, marks)
      VALUES ('pending', 'https://example.com/', 'Card', '2026-01-01T10:00:00Z', '[]')
    `
    const write = Effect.gen(function* () {
      yield* insert
      expect(committed("pending")).toBe(0)
    })
    expect(yield* Effect.flip(sql.withTransaction(Effect.andThen(write, Effect.fail("rollback"))))).toBe("rollback")
    expect(committed("pending")).toBe(0)
    yield* sql.withTransaction(write)
    expect(committed("pending")).toBe(1)
  }))))

it.effect("streams one committed event per creation, assignment and reassignment and none for refusals", () =>
  inSubmissionStore((folder) => Effect.scoped(Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const committed = yield* observeCommits("submission")
    const fs = yield* FileSystem.FileSystem
    const { request } = yield* openSubmissionHttp(folder)
    const next = yield* openFrames(request)
    expect((yield* next).kind).toBe("snapshot")
    const sample = yield* Effect.promise(cartSubmission)
    const posting = yield* Effect.forkScoped(write(request, "POST", "", sample))
    const creation = yield* next
    if (creation.kind !== "submission") throw new Error("Missing submission event")
    expect(committed(creation.submission.id)).toBe(1)
    expect(yield* readSubmission(creation.submission.id))
      .toStrictEqual(creation.submission)
    const saved = yield* savedRecord(yield* Fiber.join(posting))
    expect(creation.submission).toStrictEqual(saved)
    expect(yield* listSubmissions()).toStrictEqual([saved])
    const path = `${saved.id}/assignment`
    for (const target of [{}, { sessionId: "" }, { issueKey: "", sessionId: cartTargets.sessionId }]) {
      expect((yield* write(request, "PATCH", path, target)).status).toBe(400)
    }
    expect(yield* readSubmission(saved.id)).toStrictEqual(saved)

    const beforeRows = yield* sql`SELECT * FROM submission`
    const mediaFolder = join(folder, storage.media)
    const beforeMedia = (yield* fs.readDirectory(mediaFolder, { recursive: true })).sort()
    yield* expectRefusal(yield* write(request, "POST", "", {
      ...sample,
      marks: sample.marks.map((mark, index) => index === 1 ? { ...mark, picture: { ...mark.picture, src: "" } } : mark),
    }), 400, {
      _tag: "SubmissionInputRefused",
      reason: "missing-or-invalid-screenshot",
      message: "Hiányzó jelöléskép",
    })
    for (const marks of [[], [{ note: "Missing picture" }]]) {
      expect((yield* write(request, "POST", "", { ...sample, marks })).status).toBe(400)
    }
    yield* expectRefusal(yield* write(request, "POST", "", { ...sample, issueKey: "" }), 400, {
      _tag: "SubmissionInputRefused",
      reason: "empty-assignment-target",
      message: "Assignment targets must be non-empty.",
    })
    expect(yield* sql`SELECT * FROM submission`).toStrictEqual(beforeRows)
    expect((yield* fs.readDirectory(mediaFolder, { recursive: true })).sort()).toStrictEqual(beforeMedia)
    expect((yield* fs.readDirectory(folder)).some((name) => name.startsWith(storage.submissionPrefix))).toBe(false)

    const patching = yield* Effect.forkScoped(write(request, "PATCH", path, cartTargets))
    const assignment = yield* next
    if (assignment.kind !== "submission") throw new Error("Missing assignment event")
    expect(committed(assignment.submission.id)).toBe(2)
    expect(yield* readSubmission(assignment.submission.id))
      .toStrictEqual(assignment.submission)
    const assigned = yield* savedRecord(yield* Fiber.join(patching))
    expect(assigned).toStrictEqual({ ...saved, ...cartTargets })
    expect(assignment.submission).toStrictEqual(assigned)
    expect(yield* listSubmissions(cartTargets)).toStrictEqual([assigned])
    for (const [index, target] of [cartTargets, { issueKey: "OTHER" }].entries()) {
      const updated = yield* savedRecord(yield* write(request, "PATCH", path, target))
      expect(updated).toStrictEqual({ ...saved, ...target })
      expect(yield* next).toStrictEqual({ kind: "submission", submission: updated })
      expect(committed(saved.id)).toBe(index + 3)
      expect(yield* readSubmission(saved.id)).toStrictEqual(updated)
    }
    yield* expectRefusal(yield* write(request, "PATCH", "missing/assignment", cartTargets), 404, { _tag: "NotFound" })
    expect(yield* readSubmission(saved.id)).toStrictEqual({ ...saved, issueKey: "OTHER" })

    // The next successful write bounds the observation without a timer.
    const sentinel = yield* savedRecord(yield* write(request, "POST", "", sample))
    expect(yield* next).toStrictEqual({ kind: "submission", submission: sentinel })
    expect(committed(sentinel.id)).toBe(1)
  }))))

it.effect("opens fresh SSE snapshots with all saved assignments in order before and after reassignment", () =>
  inSubmissionStore((folder) => Effect.gen(function* () {
    const at = Date.UTC(2026, 0, 1, 10)
    yield* TestClock.setTime(at)
    const { request } = yield* openSubmissionHttp(folder)
    const sample = yield* Effect.promise(cartSubmission)
    const save = (target: typeof AssignmentRequest.Type) =>
      Effect.flatMap(write(request, "POST", "", { ...sample, ...target }), savedRecord)

    const unassigned = yield* save({})
    const issue = yield* save({ issueKey: "ONLY-TASK" })
    const session = yield* save({ sessionId: "s-only" })
    yield* TestClock.setTime(at + 1)
    const latest = yield* save({})
    const path = `${latest.id}/assignment`
    const both = yield* savedRecord(yield* write(request, "PATCH", path, cartTargets))
    expect(both).toStrictEqual({ ...latest, ...cartTargets })
    const expected = {
      kind: "snapshot",
      state: {
        reviews: [], decisions: [],
        sessions: [{ id: cartTargets.sessionId, folder: "" }, { id: "s-only", folder: "" }],
        issues: [{ key: "ONLY-TASK", title: "" }, { key: cartTargets.issueKey, title: "" }],
        submissions: [both, ...[unassigned, issue, session].sort((a, b) => a.id.localeCompare(b.id))],
      },
    }
    expect(yield* listSubmissions()).toStrictEqual(expected.state.submissions)
    const firstFrame = Effect.scoped(Effect.flatMap(openFrames(request), (next) => next))
    expect(yield* firstFrame).toStrictEqual(expected)

    const updated = yield* savedRecord(yield* write(request, "PATCH", path, { issueKey: "OTHER" }))
    expect(updated).toStrictEqual({ ...latest, issueKey: "OTHER" })
    expect(yield* firstFrame).toStrictEqual({
      ...expected,
      state: {
        ...expected.state,
        sessions: [{ id: "s-only", folder: "" }],
        issues: [{ key: "ONLY-TASK", title: "" }, { key: "OTHER", title: "" }],
        submissions: [updated, ...expected.state.submissions.slice(1)],
      },
    })
  })))
