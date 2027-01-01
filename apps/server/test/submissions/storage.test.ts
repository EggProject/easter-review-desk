import { config, storage } from "../../src/settings.ts"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { TestClock } from "effect/testing"
import { listSubmissions, readSubmission } from "@easter-review-desk/review-operations/submissions"
import { cartSubmission, cartTargets } from "./cart.ts"
import { openSubmissionHttp } from "./http.ts"
import { expectPictures } from "./pictures.ts"
import { savedRecord, write } from "./requests.ts"
import { inSubmissionStore, openSubmissionStore } from "./store.ts"

it.effect("stores all four target combinations and intersects filters by persisted ID", () =>
  inSubmissionStore((folder) => Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    expect(yield* sql`SELECT name FROM effect_sql_migrations ORDER BY migration_id`).toStrictEqual(
      ["review", "lifecycle", "intake", "marks", "batch", "tasks", "submissions"].map((name) => ({ name })),
    )
    yield* migrate(migrations)
    yield* TestClock.setTime(Date.UTC(2026, 0, 1, 10))
    const { request } = yield* openSubmissionHttp(folder)
    const sample = yield* Effect.promise(cartSubmission)
    const save = (target: { sessionId?: string; issueKey?: string }) =>
      Effect.flatMap(write(request, "POST", "", { ...sample, ...target }), savedRecord)
    const unassigned = yield* savedRecord(yield* write(request, "POST", "", {
      ...sample, marks: sample.marks.map((mark) => ({ ...mark, color: "purple" })),
    }))
    expect(unassigned.marks[0]?.color).toBe("purple")
    const issue = yield* save({ issueKey: cartTargets.issueKey })
    const session = yield* save({ sessionId: cartTargets.sessionId })
    const both = yield* save(cartTargets)

    const ids = (records: readonly { id: string }[]) => records.map(({ id }) => id).sort()
    expect(yield* listSubmissions()).toStrictEqual([unassigned, issue, session, both].sort((a, b) => a.id.localeCompare(b.id)))
    expect(ids(yield* listSubmissions({ issueKey: cartTargets.issueKey }))).toStrictEqual(ids([issue, both]))
    expect(ids(yield* listSubmissions({ sessionId: cartTargets.sessionId }))).toStrictEqual(ids([session, both]))
    expect(ids(yield* listSubmissions(cartTargets))).toStrictEqual([both.id])
    expect(yield* listSubmissions({ issueKey: cartTargets.issueKey, sessionId: "different" })).toStrictEqual([])
    for (const saved of [unassigned, issue, session, both]) {
      const read = yield* readSubmission(saved.id)
      expect(read).toStrictEqual(saved)
      if (read === undefined) throw new Error("Missing stored submission")
      expect(read.pageTitle).toBe(sample.pageTitle)
      expect(read.pageUrl).toBe(sample.pageUrl)
      expect(read.sentAt).toBe("2026-01-01T10:00:00.000Z")
      yield* expectPictures(request, read.marks, sample.marks)
    }
  }), migrations.slice(0, 7)))

it.effect("replaces targets, accepts repeats and preserves the record and pictures through invalid requests and restart", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const sample = yield* Effect.promise(cartSubmission)
    const assigned = yield* openSubmissionStore(folder, Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const fs = yield* FileSystem.FileSystem
      const { request } = yield* openSubmissionHttp(folder)
      const saved = yield* savedRecord(yield* write(request, "POST", "", sample))
      const path = `${saved.id}/assignment`
      const original = { sessionId: "s-1", issueKey: "TASK-1" }
      expect(yield* savedRecord(yield* write(request, "PATCH", path, original))).toStrictEqual({ ...saved, ...original })
      const target = { issueKey: "TASK-2" }
      const reassigned = yield* savedRecord(yield* write(request, "PATCH", path, target))
      expect(reassigned).toStrictEqual({ ...saved, ...target })
      expect(yield* readSubmission(saved.id)).toStrictEqual(reassigned)
      yield* expectPictures(request, reassigned.marks, sample.marks)
      expect(yield* savedRecord(yield* write(request, "PATCH", path, target))).toStrictEqual(reassigned)
      expect(yield* readSubmission(saved.id)).toStrictEqual(reassigned)
      const rows = yield* sql`SELECT * FROM submission`
      const media = join(folder, storage.media)
      const entries = (yield* fs.readDirectory(media, { recursive: true })).sort()
      for (const [invalidPath, body, status] of [
        ["missing/assignment", original, 404], [path, {}, 400], [path, { issueKey: "" }, 400],
      ] as const) {
        expect((yield* write(request, "PATCH", invalidPath, body)).status).toBe(status)
        expect(yield* sql`SELECT * FROM submission`).toStrictEqual(rows)
        expect((yield* fs.readDirectory(media, { recursive: true })).sort()).toStrictEqual(entries)
        yield* expectPictures(request, saved.marks, sample.marks)
      }
      return reassigned
    }))
    yield* openSubmissionStore(folder, Effect.gen(function* () {
      const { request } = yield* openSubmissionHttp(folder)
      expect(yield* readSubmission(assigned.id)).toStrictEqual(assigned)
      yield* expectPictures(request, assigned.marks, sample.marks)
    }))
  }))

it.effect("accepts both concurrent assignments and keeps one complete pair and the pictures after restart", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const sample = yield* Effect.promise(cartSubmission)
    const stored = yield* openSubmissionStore(folder, Effect.gen(function* () {
      const { request } = yield* openSubmissionHttp(folder)
      const saved = yield* savedRecord(yield* write(request, "POST", "", sample))
      const path = `${saved.id}/assignment`
      const targets = [cartTargets, { issueKey: "TASK-2", sessionId: "s-2" }]
      const candidates = yield* Effect.forEach(targets, (target) => Effect.gen(function* () {
        const assigned = yield* savedRecord(yield* write(request, "PATCH", path, target))
        expect(assigned).toStrictEqual({ ...saved, ...target })
        return assigned
      }), {
        concurrency: config.tests.pairConcurrency,
      })
      const persisted = yield* readSubmission(saved.id)
      if (persisted === undefined) throw new Error("Missing stored submission")
      expect(candidates).toContainEqual(persisted)
      yield* expectPictures(request, persisted.marks, sample.marks)
      return persisted
    }))

    yield* openSubmissionStore(folder, Effect.gen(function* () {
      const { request } = yield* openSubmissionHttp(folder)
      expect(yield* readSubmission(stored.id)).toStrictEqual(stored)
      expect(yield* listSubmissions(stored)).toStrictEqual([stored])
      yield* expectPictures(request, stored.marks, sample.marks)
    }))
  }))
