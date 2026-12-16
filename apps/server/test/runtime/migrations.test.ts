import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/migrations.ts"
import { services } from "../../src/runtime/services.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { rows } from "../tasks/database.ts"
import { start } from "./process.ts"

const schema = (folder: string) => rows(folder, "SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY name")
const history = (folder: string) => rows(folder, "SELECT * FROM effect_sql_migrations ORDER BY migration_id")
const createdAt = "2026-01-03T10:00:00.000Z"
const updatedAt = "2026-01-04T10:00:00.000Z"
const taskColumns = "task_id, review_id, n, title, created_at, status, result"
const decodeRows = Schema.decodeUnknownSync(Schema.Array(Schema.Record(Schema.String, Schema.Unknown)))

const prepare = Effect.fnUntraced(function* (_folder: string, prefix: number) {
  yield* migrate(migrations.slice(0, prefix))
  const sql = yield* SqlClient.SqlClient
  yield* sql`INSERT INTO review_identity VALUES ('retained-review')`
  yield* sql`INSERT INTO follow_task (task_id, review_id, n, title, created_at)
    VALUES ('retained-task', 'retained-review', 1, 'Follow the retained review', ${createdAt})`
  if (prefix === 8) yield* sql`UPDATE follow_task SET last_updated_at = ${updatedAt}`
}, (effect, folder) => Effect.provide(effect, services(folder)))

it.live("upgrades both previous production schemas and reopens without replay or data loss", () =>
  Effect.scoped(Effect.gen(function* () {
    const fresh = yield* tempFolder
    yield* Effect.scoped(start(fresh))
    const expected = schema(fresh)
    expect(history(fresh)).toMatchObject([
      { migration_id: 1, name: "review" }, { migration_id: 2, name: "lifecycle" },
      { migration_id: 3, name: "intake" }, { migration_id: 4, name: "marks" },
      { migration_id: 5, name: "batch" }, { migration_id: 6, name: "tasks" },
      { migration_id: 7, name: "submissions" }, { migration_id: 8, name: "task-updated-at" },
      { migration_id: 9, name: "sessions" },
    ])
    for (const prefix of [7, 8]) {
      const folder = yield* tempFolder
      yield* prepare(folder, prefix)
      const before = history(folder)
      const task = decodeRows(rows(folder, `SELECT ${taskColumns} FROM follow_task`))
        .map((row) => ({ ...row, last_updated_at: prefix === 7 ? createdAt : updatedAt }))
      const readTask = () => rows(folder, `SELECT ${taskColumns}, last_updated_at FROM follow_task`)
      yield* Effect.scoped(start(folder))
      expect(schema(folder)).toStrictEqual(expected)
      expect(history(folder).slice(0, prefix)).toStrictEqual(before)
      const upgraded = history(folder)
      expect(upgraded).toHaveLength(9)
      expect(readTask()).toStrictEqual(task)
      expect(rows(folder, "SELECT id FROM review_identity")).toStrictEqual([{ id: "retained-review" }])
      yield* Effect.scoped(start(folder))
      expect(history(folder)).toStrictEqual(upgraded)
      expect(schema(folder)).toStrictEqual(expected)
      expect(readTask()).toStrictEqual(task)
    }
  })))
