import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { beforeAll, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { services } from "../../src/runtime/services.ts"
import { archiveOriginal, migrateThroughTen, originalBatch } from "../reviews/batch/archived.ts"
import { withStore } from "../storage/fixtures.ts"
import { expectRefusal } from "../storage/migration-fixtures.ts"
import { testStore } from "../storage/test-store.ts"
import { migrate, storeLayer } from "@easter-review-desk/storage/storage"
import { releaseSchema } from "../storage/release-records.ts"
import { entry } from "./bundled-entry.ts"
import { openTestPostgres, openTransientPostgres } from "./postgres.ts"
import { launchServer } from "./process.ts"

const history = Effect.flatMap(SqlClient.SqlClient, (sql) => sql`
  SELECT migration_id, name, created_at::text FROM effect_sql_migrations ORDER BY migration_id`)
const createdAt = "2026-01-03T10:00:00.000Z"
const updatedAt = "2026-01-04T10:00:00.000Z"
const retainedTask = {
  task_id: "retained-task",
  review_id: "retained-review",
  n: 1,
  title: "Follow the retained review",
  created_at: createdAt,
  status: "working",
  result: null,
}
const seededTask = (rows: readonly unknown[], prefix: number) => {
  expect(rows, "Expected exactly the retained follow task").toStrictEqual([retainedTask])
  return [{ ...retainedTask, last_updated_at: prefix === 7 ? createdAt : updatedAt }]
}

const prepare = Effect.fnUntraced(function* (_folder: string, prefix: number, insertTask = true) {
  yield* migrate(migrations.slice(0, prefix))
  const sql = yield* SqlClient.SqlClient
  yield* sql`INSERT INTO review_identity VALUES ('retained-review')`
  if (insertTask) yield* sql`INSERT INTO follow_task (task_id, review_id, n, title, created_at)
    VALUES (${retainedTask.task_id}, ${retainedTask.review_id}, ${retainedTask.n}, ${retainedTask.title}, ${createdAt})`
  if (prefix === 8) yield* sql`UPDATE follow_task SET last_updated_at = ${updatedAt}`
  return {
    tasks: yield* sql`SELECT task_id, review_id, n, title, created_at, status, result FROM follow_task`,
    history: yield* history,
  }
}, (effect, folder) => Effect.provide(effect, services(folder, testStore(folder))))

it.live.each([7, 8])("rejects a migration-%i seed with no retained follow task", (prefix) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { tasks } = yield* prepare(folder, prefix, false)
    expect(() => seededTask(tasks, prefix)).toThrow("Expected exactly the retained follow task")
  })))

// Stop the server before reading its committed state. The outer scope closes PostgreSQL before the next start.
const afterStartup = (folder: string, open = openTestPostgres) => Effect.scoped(Effect.gen(function* () {
  const database = yield* open(folder)
  yield* Effect.scoped(launchServer(folder, database, entry))
  return yield* Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    return {
      schema: yield* releaseSchema,
      history: yield* history,
      tasks: yield* sql`SELECT task_id, review_id, n, title, created_at, status, result, last_updated_at FROM follow_task`,
      reviews: yield* sql`SELECT id FROM review_identity`,
    }
  }).pipe(Effect.provide(services(folder, storeLayer(folder, database))))
}))

describe("production schema upgrades", () => {
  const expectedHistory = [
    { migration_id: 1, name: "review" }, { migration_id: 2, name: "lifecycle" },
    { migration_id: 3, name: "intake" }, { migration_id: 4, name: "marks" },
    { migration_id: 5, name: "batch" }, { migration_id: 6, name: "tasks" },
    { migration_id: 7, name: "submissions" }, { migration_id: 8, name: "task-updated-at" },
    { migration_id: 9, name: "sessions" }, { migration_id: 10, name: "no-option-label" },
    { migration_id: 11, name: "batch-summary" },
    { migration_id: 12, name: "whole-element-marks" },
    { migration_id: 13, name: "better-auth" }, { migration_id: 14, name: "login-attempts" },
    { migration_id: 15, name: "eggproject-theme" }, { migration_id: 16, name: "extension-connection" },
  ]
  let expectedSchema: readonly string[]

  // Both upgrades target the same fresh release. Only its schema survives the fixture scope.
  beforeAll(() => Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const fresh = yield* afterStartup(folder, openTransientPostgres)
    expect(fresh.history).toMatchObject(expectedHistory)
    expect(fresh.reviews).toStrictEqual([])
    expect(fresh.tasks).toStrictEqual([])
    expectedSchema = Object.freeze(fresh.schema)
  })))

  it.live.each([7, 8])("upgrades production schema %i and reopens without replay or data loss", (prefix) =>
    Effect.gen(function* () {
      const folder = yield* tempFolder
      const before = yield* prepare(folder, prefix)
      const task = seededTask(before.tasks, prefix)
      const upgraded = yield* afterStartup(folder)
      expect(upgraded.schema).toStrictEqual(expectedSchema)
      expect(upgraded.history.slice(0, prefix)).toStrictEqual(before.history)
      expect(upgraded.history).toMatchObject(expectedHistory)
      expect(upgraded.tasks).toStrictEqual(task)
      expect(upgraded.reviews).toStrictEqual([{ id: "retained-review" }])
      const reopened = yield* afterStartup(folder)
      expect(reopened).toStrictEqual(upgraded)
    }))
})

it.live("rolls back step ten when eleven fails and reports no private rows, readiness or listener", () =>
  expectRefusal(Effect.gen(function* () {
    yield* migrate(migrations.slice(0, 9))
    yield* archiveOriginal
    const sql = yield* SqlClient.SqlClient
    yield* sql`DELETE FROM review_frame_result WHERE frame_id = 'frame-01'`
  }), "Migration 11 (batch-summary) failed", migrations, ["no-option-label", "batch-summary"]))

it.live("restores the original batch with the bundled eleventh migration and verifies its checksum on restart", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, migrateThroughTen.pipe(Effect.andThen(archiveOriginal)))
    const upgraded = yield* afterStartup(folder)
    const archived = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      return yield* sql`SELECT d.batch, d.option_label, d.note, h.checksum
        FROM review_decision d CROSS JOIN effect_sql_migrations h
        WHERE d.id = 'D-0001' AND h.migration_id = 11`
    })
    const expected = [{
      batch: JSON.stringify(originalBatch), option_label: "", note: "", checksum: migrations.at(10)?.checksum,
    }]
    expect(yield* withStore(folder, archived)).toStrictEqual(expected)
    expect(yield* afterStartup(folder)).toStrictEqual(upgraded)
    expect(yield* withStore(folder, archived)).toStrictEqual(expected)
  }))
