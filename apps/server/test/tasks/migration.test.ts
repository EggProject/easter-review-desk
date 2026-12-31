import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { openBatchStore, openHistoricalBatchStore } from "../reviews/batch/store.ts"
import { actedAt, later, sentAt, taskClient, working } from "./client.ts"
import { hasColumn } from "@easter-review-desk/storage/sql-columns"
import { startTaskProcess } from "./process.ts"

it.effect("backfills existing closed and working tasks from creation when opening an old store", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const id = "r-legacy"
    const closed = { ...working(`${id}:1`, sentAt), status: "cancelled", result: { status: "stopped" } }
    const live = working(`${id}:2`, actedAt)
    yield* openHistoricalBatchStore(folder, Effect.gen(function* () {
      yield* migrate(migrations.slice(0, 6))
      const sql = yield* SqlClient.SqlClient
      yield* sql`INSERT INTO review_identity (id) VALUES (${id})`
      yield* sql`
        INSERT INTO follow_task (task_id, review_id, n, title, created_at, status, result) VALUES
          (${closed.taskId}, ${id}, 1, ${closed.title}, ${closed.createdAt}, 'cancelled', ${JSON.stringify(closed.result)}),
          (${live.taskId}, ${id}, 2, ${live.title}, ${live.createdAt}, 'working', NULL)
      `
      expect(yield* hasColumn("follow_task", "last_updated_at")).toBe(false)
    }))
    yield* Effect.scoped(Effect.gen(function* () {
      const client = taskClient(yield* startTaskProcess(folder))
      expect(yield* client.read(closed.taskId, later)).toStrictEqual(closed)
      expect(yield* client.read(live.taskId, later)).toStrictEqual(live)
    }))
    const timestamps = yield* openBatchStore(folder, Effect.flatMap(SqlClient.SqlClient, (sql) =>
      sql`SELECT last_updated_at FROM follow_task ORDER BY n`))
    expect(timestamps).toStrictEqual([{ last_updated_at: sentAt }, { last_updated_at: actedAt }])
  })))
