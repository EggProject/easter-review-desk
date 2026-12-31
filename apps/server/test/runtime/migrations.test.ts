import { config } from "../../src/config.ts"
import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/migrations.ts"
import { services } from "../../src/runtime/services.ts"
import { testStore } from "../storage/test-store.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { releaseSchema } from "../storage/release-records.ts"
import { entry } from "./bundled-entry.ts"
import { start } from "./process.ts"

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

const afterStartup = Effect.fnUntraced(function* (folder: string) {
  yield* Effect.scoped(start(folder, entry))
  return yield* Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    return {
      schema: yield* releaseSchema,
      history: yield* history,
      tasks: yield* sql`SELECT task_id, review_id, n, title, created_at, status, result, last_updated_at FROM follow_task`,
      reviews: yield* sql`SELECT id FROM review_identity`,
    }
  }).pipe(Effect.provide(services(folder, testStore(folder))))
})

it.live("upgrades both previous production schemas and reopens without replay or data loss", () =>
  Effect.scoped(Effect.gen(function* () {
    const fresh = yield* tempFolder
    const expected = yield* afterStartup(fresh)
    const expectedHistory = [
      { migration_id: 1, name: "review" }, { migration_id: 2, name: "lifecycle" },
      { migration_id: 3, name: "intake" }, { migration_id: 4, name: "marks" },
      { migration_id: 5, name: "batch" }, { migration_id: 6, name: "tasks" },
      { migration_id: 7, name: "submissions" }, { migration_id: 8, name: "task-updated-at" },
      { migration_id: 9, name: "sessions" }, { migration_id: 10, name: "no-option-label" },
      { migration_id: 11, name: "batch-summary" },
      { migration_id: 12, name: "whole-element-marks" },
    ]
    expect(expected.history).toMatchObject(expectedHistory)
    yield* Effect.forEach([7, 8], (prefix) => Effect.gen(function* () {
      const folder = yield* tempFolder
      const before = yield* prepare(folder, prefix)
      const task = seededTask(before.tasks, prefix)
      const upgraded = yield* afterStartup(folder)
      expect(upgraded.schema).toStrictEqual(expected.schema)
      expect(upgraded.history.slice(0, prefix)).toStrictEqual(before.history)
      expect(upgraded.history).toMatchObject(expectedHistory)
      expect(upgraded.tasks).toStrictEqual(task)
      expect(upgraded.reviews).toStrictEqual([{ id: "retained-review" }])
      expect(yield* afterStartup(folder)).toStrictEqual(upgraded)
    }), { concurrency: config.tests.fanoutConcurrency, discard: true })
  })))
