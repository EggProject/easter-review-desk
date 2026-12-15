import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { reopenOnOwnerMark } from "../../reviews/batch/migrations/owner-marks.ts"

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
      result TEXT CHECK (json_valid(result)),
      UNIQUE (review_id, n),
      CHECK ((status = 'working') = (result IS NULL))
    )
  `
  yield* sql`
    CREATE UNIQUE INDEX follow_task_live ON follow_task (review_id) WHERE status = 'working'
  `
  yield* sql`
    CREATE VIEW follow_comments AS
    SELECT review_id, json_group_array(json_object(
      'id', 'c-' || review_id || '-' || n, 'author', author, 'text', text, 'at', at
    ) ORDER BY n) AS comments
    FROM review_comment GROUP BY review_id
  `
  yield* sql`
    CREATE VIEW follow_decision AS
    SELECT id, json_patch(json_object(
      'id', id, 'reviewId', review_id, 'reviewTitle', review_title, 'issueKey', issue_key,
      'sessionId', session_id, 'outcome', outcome, 'optionLabel', option_label, 'note', note, 'at', at
    ), json_object('optionId', option_id)) AS decision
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
  yield* sql`
    CREATE TRIGGER follow_task_on_decision AFTER INSERT ON review_decision
    BEGIN
      UPDATE follow_task SET status = 'completed', ${eventTime} result = json_object(
        'status', 'decided',
        'comments', json(COALESCE((SELECT comments FROM follow_comments WHERE review_id = NEW.review_id), '[]')),
        'decision', json((SELECT decision FROM follow_decision WHERE id = NEW.id))
      ) WHERE review_id = NEW.review_id AND status = 'working';
    END
  `
  yield* sql`
    CREATE TRIGGER follow_task_on_owner_comment AFTER INSERT ON review_comment WHEN NEW.author = 'user'
    BEGIN
      UPDATE follow_task SET status = 'completed', ${eventTime} result = json_object(
        'status', (SELECT status FROM review_lifecycle WHERE review_id = NEW.review_id),
        'comments', json((SELECT comments FROM follow_comments WHERE review_id = NEW.review_id))
      ) WHERE review_id = NEW.review_id AND status = 'working';
    END
  `
  yield* sql`
    CREATE TRIGGER follow_task_on_withdrawal AFTER UPDATE OF status ON review_lifecycle WHEN NEW.status = 'superseded'
    BEGIN
      UPDATE follow_task SET status = 'completed', ${withdrawalTime} result = json_object('status', 'withdrawn')
      WHERE review_id = NEW.review_id AND status = 'working';
    END
  `
  // Intake opens the saved round as waiting-user in the same transaction.
  yield* sql`
    CREATE TRIGGER follow_task_on_new_round AFTER INSERT ON review_intake WHEN NEW.n > 1
    BEGIN
      UPDATE follow_task SET status = 'completed', ${roundTime} result = json_object(
        'status', 'waiting-user',
        'comments', json(COALESCE((SELECT comments FROM follow_comments WHERE review_id = NEW.review_id), '[]'))
      ) WHERE review_id = NEW.review_id AND status = 'working';
    END
  `
})

export const tasksMigration = { id: 6, name: "tasks", run: createTasks }
