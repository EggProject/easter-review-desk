import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import type { Migration } from "../../storage/migrator.ts"

const createSessions = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE session (
      id TEXT PRIMARY KEY NOT NULL,
      folder TEXT NOT NULL
    )
  `
})

export const sessionsMigration: Migration = { id: 9, name: "sessions", run: createSessions }
