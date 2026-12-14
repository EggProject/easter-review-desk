import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { listSubmissions, readSubmission } from "../../src/submissions/read.ts"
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
    yield* TestClock.setTime(Date.UTC(2026, 0, 1, 10))
    const { request } = yield* openSubmissionHttp(folder)
    const sample = yield* Effect.promise(cartSubmission)
    const save = (target: { sessionId?: string; issueKey?: string }) =>
      Effect.flatMap(write(request, "POST", "", { ...sample, ...target }), savedRecord)
    const unassigned = yield* save({})
    const issue = yield* save({ issueKey: cartTargets.issueKey })
    const session = yield* save({ sessionId: cartTargets.sessionId })
    const both = yield* save(cartTargets)

    const ids = (records: readonly { id: string }[]) => records.map(({ id }) => id).sort()
    expect(ids(yield* listSubmissions())).toStrictEqual([unassigned.id])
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
  })))

it.effect("accepts one of two concurrent assignments and keeps the winner and pictures after restart", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const sample = yield* Effect.promise(cartSubmission)
    const winner = yield* openSubmissionStore(folder, Effect.gen(function* () {
      const { request } = yield* openSubmissionHttp(folder)
      const saved = yield* savedRecord(yield* write(request, "POST", "", sample))
      const path = `${saved.id}/assignment`
      const targets = [{ issueKey: cartTargets.issueKey }, { sessionId: cartTargets.sessionId }]
      const responses = yield* Effect.forEach(targets, (target) => write(request, "PATCH", path, target), {
        concurrency: 2,
      })
      expect(responses.map(({ status }) => status).sort()).toStrictEqual([200, 409])
      const index = responses.findIndex(({ status }) => status === 200)
      const response = responses[index]
      const target = targets[index]
      if (response === undefined || target === undefined) throw new Error("Missing winning assignment")
      const assigned = yield* savedRecord(response)
      expect(assigned).toStrictEqual({ ...saved, ...target })
      return { assigned, target }
    }))

    yield* openSubmissionStore(folder, Effect.gen(function* () {
      const { request } = yield* openSubmissionHttp(folder)
      expect(yield* readSubmission(winner.assigned.id)).toStrictEqual(winner.assigned)
      expect(yield* listSubmissions(winner.target)).toStrictEqual([winner.assigned])
      expect(yield* listSubmissions()).toStrictEqual([])
      yield* expectPictures(request, winner.assigned.marks, sample.marks)
    }))
  }))
