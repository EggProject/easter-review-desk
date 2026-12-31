import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { migrate, StoreMigrator } from "@easter-review-desk/storage/storage"
import { expect } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { vi } from "vitest"
import { config } from "../../src/config.ts"
import { serve } from "../../src/runtime/serve.ts"
import { withStore } from "./fixtures.ts"
import { MigrationPlan, migrations, startup } from "../../src/runtime/store.ts"
import { openTestPostgres } from "../runtime/postgres.ts"
import { releaseSchema } from "./release-records.ts"

const snapshot = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const tables = yield* sql<{ name: string }>`SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name`
  const rows = []
  for (const { name } of tables) {
    rows.push([name, yield* sql`SELECT row_to_json(t)::text AS value FROM ${sql(name)} t ORDER BY 1`])
  }
  return { schema: yield* releaseSchema, rows }
})

// Exercise the real SQL twice. The first attempt records even tentative writes.
// The next attempts the normal server startup against the same persisted database.
export const expectRefusal = Effect.fnUntraced(function* (
  prepare: Effect.Effect<unknown, unknown, SqlClient.SqlClient | StoreMigrator>,
  reason: string, steps: typeof migrations = migrations, attempted: readonly string[] = [],
) {
  const kind = attempted.length ? "Failed" : "BadState"
  const folder = yield* tempFolder
  const before = yield* withStore(folder, Effect.gen(function* () {
    yield* prepare
    const before = yield* snapshot
    const store = yield* StoreMigrator
    const writes: string[] = []
    const observe = (operation: string) => Effect.sync(() => { writes.push(operation) })
    const tracked = Layer.succeed(StoreMigrator, {
      ...store,
      adopt: (schema, entries) => observe("adopt").pipe(Effect.andThen(store.adopt(schema, entries))),
      apply: step => observe(step.name).pipe(Effect.andThen(store.apply(step))),
      record: digest => observe("record").pipe(Effect.andThen(store.record(digest))),
    })
    const refusal = yield* Effect.flip(migrate(steps, startup).pipe(Effect.provide(tracked)))
    expect(refusal).toMatchObject({ _tag: "MigrationError", kind, message: reason })
    expect(writes).toEqual(attempted)
    expect(yield* snapshot).toStrictEqual(before)
    return before
  }))
  const listener = yield* Effect.acquireRelease(
    Effect.sync(() => vi.spyOn(Bun, "serve").mockImplementation(() => { throw new Error("Premature listener") })),
    spy => Effect.sync(() => { spy.mockRestore() }),
  )
  const ready = yield* Effect.acquireRelease(
    Effect.sync(() => vi.spyOn(console, "log")),
    spy => Effect.sync(() => { spy.mockRestore() }),
  )
  const failure = yield* Effect.scoped(Effect.flatMap(openTestPostgres(folder), database => Effect.flip(serve({
    host: config.listener.host, port: 0, dataFolder: folder, database,
  }).pipe(Effect.provide(Layer.succeed(MigrationPlan, steps))))))
  expect(failure).toMatchObject({ _tag: "MigrationError", kind, message: reason })
  expect(failure.cause).toBeUndefined()
  expect(listener).not.toHaveBeenCalled()
  expect(ready).not.toHaveBeenCalled()
  expect(yield* withStore(folder, snapshot)).toStrictEqual(before)
})
