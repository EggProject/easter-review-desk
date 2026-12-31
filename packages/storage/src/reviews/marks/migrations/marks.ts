import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { isJson } from "../../../storage/sql/json.ts"

export const marksMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE review_mark (
      id TEXT PRIMARY KEY NOT NULL,
      review_id TEXT NOT NULL,
      round INTEGER NOT NULL,
      n BIGINT NOT NULL CHECK (n > 0),
      marker TEXT NOT NULL CHECK (${isJson(sql, sql`marker`)}),
      capture TEXT UNIQUE,
      UNIQUE (review_id, n),
      FOREIGN KEY (review_id, round) REFERENCES review_intake(review_id, n)
    )
  `
})
