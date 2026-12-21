import { storage } from "../../src/config.ts"
import type { AssignmentRequest } from "@easter-review-desk/contract/http/submissions/requests"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { testDialect, testStore } from "../storage/test-store.ts"
import { listSubmissions, readSubmission } from "../../src/submissions/read.ts"
import { openFrames } from "../events/frames.ts"
import { cartSubmission, cartTargets } from "./cart.ts"
import { openSubmissionHttp } from "./http.ts"
import { savedRecord, write } from "./requests.ts"
import { inSubmissionStore } from "./store.ts"

const expectRefusal = Effect.fnUntraced(function* (response: Response, status: number, body: unknown) {
  expect(response.status).toBe(status)
  expect(yield* Effect.promise(() => response.json())).toStrictEqual(body)
})

it.effect("streams one committed event per creation, assignment and reassignment and none for refusals", () =>
  inSubmissionStore((folder) => Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    const { request } = yield* openSubmissionHttp(folder)
    const next = yield* openFrames(request)
    expect((yield* next).kind).toBe("snapshot")
    // A second SQLite reader observes commits. PGlite serializes observers on its single connection.
    const observer = testDialect === "sqlite"
      ? yield* Layer.build(testStore(folder))
      : yield* Effect.context<SqlClient.SqlClient>()

    const sample = yield* Effect.promise(cartSubmission)
    const posting = yield* Effect.forkScoped(write(request, "POST", "", sample))
    const creation = yield* next
    if (creation.kind !== "submission") throw new Error("Missing submission event")
    expect(yield* readSubmission(creation.submission.id).pipe(Effect.provideContext(observer)))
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
    expect(yield* readSubmission(assignment.submission.id).pipe(Effect.provideContext(observer)))
      .toStrictEqual(assignment.submission)
    const assigned = yield* savedRecord(yield* Fiber.join(patching))
    expect(assigned).toStrictEqual({ ...saved, ...cartTargets })
    expect(assignment.submission).toStrictEqual(assigned)
    expect(yield* listSubmissions(cartTargets)).toStrictEqual([assigned])
    for (const target of [cartTargets, { issueKey: "OTHER" }]) {
      const updated = yield* savedRecord(yield* write(request, "PATCH", path, target))
      expect(updated).toStrictEqual({ ...saved, ...target })
      expect(yield* next).toStrictEqual({ kind: "submission", submission: updated })
      expect(yield* readSubmission(saved.id).pipe(Effect.provideContext(observer))).toStrictEqual(updated)
    }
    yield* expectRefusal(yield* write(request, "PATCH", "missing/assignment", cartTargets), 404, { _tag: "NotFound" })
    expect(yield* readSubmission(saved.id)).toStrictEqual({ ...saved, issueKey: "OTHER" })

    // The next successful write bounds the observation without a timer.
    const sentinel = yield* savedRecord(yield* write(request, "POST", "", sample))
    expect(yield* next).toStrictEqual({ kind: "submission", submission: sentinel })
  })))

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
