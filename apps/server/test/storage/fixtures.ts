import { BunFileSystem } from "@effect/platform-bun"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { testStore } from "./test-store.ts"

export const withStore = <A, E, R>(folder: string, program: Effect.Effect<A, E, R>) =>
  program.pipe(
    Effect.provide(testStore(folder)),
    Effect.provide(MediaFinalizer.layer),
    Effect.provide(BunFileSystem.layer),
  )

export const prepare = Effect.gen(function* () {
  yield* migrate(migrations)
  const sql = yield* SqlClient.SqlClient
  yield* sql`CREATE TABLE fixture_items (id TEXT PRIMARY KEY, body TEXT NOT NULL, media TEXT NOT NULL)`
  yield* sql`CREATE TABLE fixture_decisions (id TEXT PRIMARY KEY, body TEXT NOT NULL)`
})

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
