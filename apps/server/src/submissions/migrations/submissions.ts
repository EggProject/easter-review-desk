import { Effect } from "effect"
import { SqlClient } from "effect/sql"

const createSubmissions = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE submission (
      id TEXT PRIMARY KEY NOT NULL,
      page_url TEXT NOT NULL,
      page_title TEXT NOT NULL,
      sent_at TEXT NOT NULL,
      marks TEXT NOT NULL,
      session_id TEXT CHECK (session_id <> ''),
      issue_key TEXT CHECK (issue_key <> '')
    )
  `
  yield* sql`CREATE INDEX submission_by_issue ON submission (issue_key)`
  yield* sql`CREATE INDEX submission_by_session ON submission (session_id)`
})

export const submissionsMigration = { id: 7, name: "submissions", run: createSubmissions }
