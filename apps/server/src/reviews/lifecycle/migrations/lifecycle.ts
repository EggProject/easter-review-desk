import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export const lifecycleMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE review_lifecycle (
      review_id TEXT PRIMARY KEY NOT NULL REFERENCES review_identity(id),
      status TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      issue_key TEXT NOT NULL,
      session_id TEXT NOT NULL,
      options TEXT NOT NULL,
      withdrawal_reason TEXT
    )
  `
  yield* sql`
    CREATE TABLE review_decision (
      id TEXT PRIMARY KEY NOT NULL,
      review_id TEXT NOT NULL REFERENCES review_lifecycle(review_id),
      review_title TEXT NOT NULL,
      issue_key TEXT NOT NULL,
      session_id TEXT NOT NULL,
      outcome TEXT NOT NULL,
      option_id TEXT,
      option_label TEXT NOT NULL,
      note TEXT NOT NULL,
      at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX review_decision_by_review ON review_decision (review_id)`
  yield* sql`
    CREATE TABLE review_comment (
      review_id TEXT NOT NULL REFERENCES review_lifecycle(review_id),
      n INTEGER NOT NULL,
      author TEXT NOT NULL,
      text TEXT NOT NULL,
      at TEXT NOT NULL,
      PRIMARY KEY (review_id, n)
    )
  `
})
