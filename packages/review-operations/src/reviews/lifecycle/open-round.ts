import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { StoredOptions, type RoundFacts } from "./item.ts"

export const openRound = Effect.fnUntraced(function* (reviewId: string, facts: RoundFacts) {
  const sql = yield* SqlClient.SqlClient
  const options = Schema.encodeSync(StoredOptions)(facts.options)
  yield* sql`
    INSERT INTO review_lifecycle (review_id, status, kind, title, issue_key, session_id, options)
    VALUES (${reviewId}, 'waiting-user', ${facts.kind}, ${facts.title}, ${facts.issueKey}, ${facts.sessionId}, ${options})
    ON CONFLICT (review_id) DO UPDATE SET
      status = excluded.status, kind = excluded.kind, title = excluded.title,
      issue_key = excluded.issue_key, session_id = excluded.session_id, options = excluded.options
  `
})
