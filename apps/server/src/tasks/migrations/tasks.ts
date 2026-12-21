import { Effect } from "effect"
import { SqlClient, type Statement } from "effect/sql"
import { reopenOnOwnerMark } from "../../reviews/batch/migrations/owner-marks.ts"
import { isJson, jsonArray, jsonObject, jsonParse, jsonText } from "../../storage/sql/json.ts"
import { createTrigger } from "../../storage/sql/trigger.ts"

const createTasks = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE follow_task (
      task_id TEXT PRIMARY KEY NOT NULL,
      review_id TEXT NOT NULL REFERENCES review_identity(id),
      n INTEGER NOT NULL CHECK (n > 0),
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'working' CHECK (status IN ('working', 'completed', 'cancelled')),
      result TEXT CHECK (${isJson(sql, sql`result`)}),
      UNIQUE (review_id, n),
      CHECK ((status = 'working') = (result IS NULL))
    )
  `
  yield* sql`
    CREATE UNIQUE INDEX follow_task_live ON follow_task (review_id) WHERE status = 'working'
  `
  const comment = jsonObject(sql, [
    ["id", sql`'c-' || review_id || '-' || n`], ["author", sql`author`], ["text", sql`text`], ["at", sql`at`],
  ])
  yield* sql`
    CREATE VIEW follow_comments AS
    SELECT review_id, ${jsonText(sql, jsonArray(sql, comment, sql`n`))} AS comments
    FROM review_comment GROUP BY review_id
  `
  const decision: ReadonlyArray<readonly [string, Statement.Fragment]> = [
    ["id", sql`id`], ["reviewId", sql`review_id`], ["reviewTitle", sql`review_title`], ["issueKey", sql`issue_key`],
    ["sessionId", sql`session_id`], ["outcome", sql`outcome`], ["optionLabel", sql`option_label`], ["note", sql`note`],
    ["at", sql`at`],
  ]
  // A decision without a chosen option has no optionId member.
  yield* sql`
    CREATE VIEW follow_decision AS
    SELECT id, ${jsonText(sql, sql`CASE WHEN option_id IS NULL THEN ${jsonObject(sql, decision)}
      ELSE ${jsonObject(sql, [...decision, ["optionId", sql`option_id`]])} END`)} AS decision
    FROM review_decision
  `
  yield* createTaskCloseTriggers(false)
  yield* reopenOnOwnerMark
})

export const createTaskCloseTriggers = Effect.fnUntraced(function* (recordTime: boolean) {
  const sql = yield* SqlClient.SqlClient
  const eventTime = recordTime ? sql`last_updated_at = NEW.at,` : sql``
  const withdrawalTime = recordTime ? sql`last_updated_at = NEW.withdrawn_at,` : sql``
  const roundTime = recordTime ? sql`last_updated_at = (
    SELECT at FROM review_round WHERE review_id = NEW.review_id AND n = NEW.n
  ),` : sql``
  const comments = sql`(SELECT comments FROM follow_comments WHERE review_id = NEW.review_id)`
  const allComments = jsonParse(sql, sql`COALESCE(${comments}, '[]')`)
  const close = (time: Statement.Fragment, result: ReadonlyArray<readonly [string, Statement.Fragment]>) => sql`
    UPDATE follow_task SET status = 'completed', ${time} result = ${jsonText(sql, jsonObject(sql, result))}
    WHERE review_id = NEW.review_id AND status = 'working';
  `
  yield* createTrigger({
    name: "follow_task_on_decision",
    event: sql`AFTER INSERT ON review_decision`,
    body: close(eventTime, [
      ["status", sql`'decided'`],
      ["comments", allComments],
      ["decision", jsonParse(sql, sql`(SELECT decision FROM follow_decision WHERE id = NEW.id)`)],
    ]),
  })
  yield* createTrigger({
    name: "follow_task_on_owner_comment",
    event: sql`AFTER INSERT ON review_comment`,
    when: sql`NEW.author = 'user'`,
    body: close(eventTime, [
      ["status", sql`(SELECT status FROM review_lifecycle WHERE review_id = NEW.review_id)`],
      ["comments", jsonParse(sql, comments)],
    ]),
  })
  yield* createTrigger({
    name: "follow_task_on_withdrawal",
    event: sql`AFTER UPDATE OF status ON review_lifecycle`,
    when: sql`NEW.status = 'superseded'`,
    body: close(withdrawalTime, [["status", sql`'withdrawn'`]]),
  })
  // Intake opens the saved round as waiting-user in the same transaction.
  yield* createTrigger({
    name: "follow_task_on_new_round",
    event: sql`AFTER INSERT ON review_intake`,
    when: sql`NEW.n > 1`,
    body: close(roundTime, [["status", sql`'waiting-user'`], ["comments", allComments]]),
  })
})

export const tasksMigration = { id: 6, name: "tasks", run: createTasks }
