import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { createTrigger } from "../../../storage/sql/trigger.ts"

export const intakeMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE review_intake (
      review_id TEXT NOT NULL,
      n DOUBLE PRECISION NOT NULL,
      page TEXT NOT NULL,
      content TEXT NOT NULL,
      media TEXT NOT NULL,
      decision_id TEXT UNIQUE REFERENCES review_decision(id),
      PRIMARY KEY (review_id, n),
      FOREIGN KEY (review_id, n) REFERENCES review_round(review_id, n)
    )
  `
  // The lifecycle writes the decision while its round is still current.
  yield* createTrigger({
    name: "review_intake_record_decision",
    event: sql`AFTER INSERT ON review_decision`,
    body: sql`
      UPDATE review_intake SET decision_id = NEW.id
      WHERE review_id = NEW.review_id
        AND n = (SELECT MAX(n) FROM review_round WHERE review_id = NEW.review_id);
    `,
  })
})
