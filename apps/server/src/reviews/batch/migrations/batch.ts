import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export const batchMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE review_frame_result (
      review_id TEXT NOT NULL,
      round INTEGER NOT NULL,
      frame_id TEXT NOT NULL,
      verdict TEXT NOT NULL CHECK (verdict IN ('ok', 'change')),
      note TEXT CHECK (verdict = 'change' OR note IS NULL),
      PRIMARY KEY (review_id, round, frame_id),
      FOREIGN KEY (review_id, round) REFERENCES review_intake(review_id, n)
    )
  `
  // A new own mark supersedes an approval even after that mark is later deleted.
  yield* sql`
    CREATE TRIGGER review_frame_reopen_on_mark AFTER INSERT ON review_mark
    WHEN json_extract(NEW.marker, '$.frameId') IS NOT NULL
    BEGIN
      DELETE FROM review_frame_result
      WHERE review_id = NEW.review_id AND round = NEW.round
        AND frame_id = json_extract(NEW.marker, '$.frameId') AND verdict = 'ok';
    END
  `
})
