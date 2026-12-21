import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export const reviewMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`CREATE TABLE review_identity (id TEXT PRIMARY KEY NOT NULL)`
  yield* sql`CREATE TABLE review_round (review_id TEXT NOT NULL REFERENCES review_identity(id), n DOUBLE PRECISION NOT NULL, at TEXT NOT NULL, summary TEXT NOT NULL, outcome TEXT, note TEXT, PRIMARY KEY (review_id, n))`
})
