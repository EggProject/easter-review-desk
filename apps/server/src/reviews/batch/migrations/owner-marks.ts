import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export const reopenOnOwnerMark = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`DROP TRIGGER review_frame_reopen_on_mark`
  yield* sql`
    CREATE TRIGGER review_frame_reopen_on_mark AFTER INSERT ON review_mark
    WHEN json_extract(NEW.marker, '$.frameId') IS NOT NULL
      AND COALESCE(json_extract(NEW.marker, '$.author'), 'user') = 'user'
    BEGIN
      DELETE FROM review_frame_result
      WHERE review_id = NEW.review_id AND round = NEW.round
        AND frame_id = json_extract(NEW.marker, '$.frameId') AND verdict = 'ok';
    END
  `
})
