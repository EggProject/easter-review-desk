import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { jsonField } from "../../../storage/sql/json.ts"
import { createTrigger, dropTrigger } from "../../../storage/sql/trigger.ts"

export const reopenOnOwnerMark = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const frameId = jsonField(sql, sql`NEW.marker`, "frameId")
  yield* dropTrigger("review_frame_reopen_on_mark", "review_mark")
  yield* createTrigger({
    name: "review_frame_reopen_on_mark",
    event: sql`AFTER INSERT ON review_mark`,
    when: sql`${frameId} IS NOT NULL
      AND COALESCE(${jsonField(sql, sql`NEW.marker`, "author")}, 'user') = 'user'`,
    body: sql`
      DELETE FROM review_frame_result
      WHERE review_id = NEW.review_id AND round = NEW.round
        AND frame_id = ${frameId} AND verdict = 'ok';
    `,
  })
})
