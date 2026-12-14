import { BunFileSystem } from "@effect/platform-bun"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrate } from "../../src/storage/migrator.ts"
import { reviewMigration } from "../../src/storage/migrations/review.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"
import { storeLayer } from "../../src/storage/store.ts"

const first = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`CREATE TABLE migration_order (name TEXT NOT NULL)`
  yield* sql`INSERT INTO migration_order VALUES ('first')`
  yield* sql`CREATE TABLE fixture_items (id TEXT PRIMARY KEY, body TEXT NOT NULL, media TEXT NOT NULL)`
})

const second = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`INSERT INTO migration_order VALUES ('second')`
  yield* sql`CREATE TABLE fixture_decisions (id TEXT PRIMARY KEY, body TEXT NOT NULL)`
})

export const migrations = [
  { id: 1, name: "first", run: first },
  { id: 2, name: "second", run: second },
  { id: 3, name: "review", run: reviewMigration },
] as const

export const withStore = <A, E, R>(folder: string, program: Effect.Effect<A, E, R>) =>
  program.pipe(
    Effect.provide(storeLayer(folder)),
    Effect.provide(MediaFinalizer.layer),
    Effect.provide(BunFileSystem.layer),
  )

export const prepare = migrate(migrations)

export const item = {
  id: "old-item", title: "Sample", question: "Ready?", issueKey: "sample", sessionId: "session",
  page: "sample", tags: [], status: "decided", createdAt: "2020-01-01T00:00:00Z", rounds: [],
  options: [], markers: [], comments: [], decisionId: "old-decision", kind: "text",
  before: { label: "before", text: "old" }, after: { label: "after", text: "new" },
}

export const decision = {
  id: "old-decision", reviewId: "old-item", reviewTitle: "Sample", issueKey: "sample",
  sessionId: "session", outcome: "accepted", optionLabel: "", note: "Keep this note",
  at: "2020-01-01T00:00:00Z",
}

export const bytes = new TextEncoder().encode("sample media bytes")
