import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/migrations.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { transientTestStore } from "./test-store.ts"

// Each trigger and the foreign keys behave the same on the selected test database.
const inStore = <A, E>(use: Effect.Effect<A, E, SqlClient.SqlClient>) => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  return yield* migrate(migrations).pipe(
    Effect.andThen(use),
    Effect.provide(transientTestStore(folder)),
    Effect.provide(BunFileSystem.layer),
  )
}))

const roundAt = "2026-02-01T10:00:00.000Z"
const eventAt = "2026-02-01T11:00:00.000Z"
const decodeTask = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({
  status: Schema.String,
  last_updated_at: Schema.String,
  result: Schema.NullOr(Schema.fromJsonString(Schema.Unknown)),
})))

const seedReview = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`INSERT INTO review_identity (id) VALUES (${id})`
  yield* sql`INSERT INTO review_round (review_id, n, at, summary) VALUES (${id}, 1, ${roundAt}, 'first')`
  yield* sql`
    INSERT INTO review_lifecycle (review_id, status, kind, title, issue_key, session_id, options)
    VALUES (${id}, 'waiting-user', 'text', 'Title', 'ISSUE-1', 'session', '[]')
  `
  yield* sql`INSERT INTO review_intake (review_id, n, page, content, media) VALUES (${id}, 1, 'page', '{}', '{}')`
})

const seedTask = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    INSERT INTO follow_task (task_id, review_id, n, title, created_at, last_updated_at)
    VALUES (${`${id}:1`}, ${id}, 1, 'Title', ${roundAt}, ${roundAt})
  `
})

const readTask = Effect.fnUntraced(function* (id: string) {
  const sql = yield* SqlClient.SqlClient
  return decodeTask(yield* sql`SELECT status, last_updated_at, result FROM follow_task WHERE review_id = ${id}`)
})

const insertDecision = Effect.fnUntraced(function* (id: string, decision: string, optionId: string | null) {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    INSERT INTO review_decision (id, review_id, review_title, issue_key, session_id, outcome, option_id, option_label, note, at)
    VALUES (${decision}, ${id}, 'Title', 'ISSUE-1', 'session', 'accepted', ${optionId}, 'Label', 'Note', ${eventAt})
  `
})

it.effect("review_intake_record_decision links a new decision to the current round", () => inStore(Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* seedReview("r-link")
  yield* insertDecision("r-link", "D-0001", null)
  expect(yield* sql`SELECT n, decision_id FROM review_intake WHERE review_id = 'r-link'`)
    .toStrictEqual([{ n: 1, decision_id: "D-0001" }])
})))

it.effect("review_frame_reopen_on_mark removes an approval only for a new own mark on that frame", () => inStore(Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* seedReview("r-frame")
  for (const frame of ["frame-a", "frame-b"]) {
    yield* sql`INSERT INTO review_frame_result (review_id, round, frame_id, verdict) VALUES ('r-frame', 1, ${frame}, 'ok')`
  }
  const mark = (id: string, n: number, marker: object) =>
    sql`INSERT INTO review_mark (id, review_id, round, n, marker) VALUES (${id}, 'r-frame', 1, ${n}, ${JSON.stringify(marker)})`
  yield* mark("agent", 1, { frameId: "frame-a", author: "agent" })
  yield* mark("plain", 2, { note: "No frame." })
  expect(yield* sql`SELECT frame_id FROM review_frame_result ORDER BY frame_id`)
    .toStrictEqual([{ frame_id: "frame-a" }, { frame_id: "frame-b" }])
  yield* mark("own", 3, { frameId: "frame-a" })
  expect(yield* sql`SELECT frame_id FROM review_frame_result ORDER BY frame_id`).toStrictEqual([{ frame_id: "frame-b" }])
})))

it.effect("follow_task_on_decision completes the working task with the decision and the comments", () => inStore(Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* seedReview("r-decide")
  yield* seedTask("r-decide")
  yield* sql`INSERT INTO review_comment (review_id, n, author, text, at) VALUES ('r-decide', 1, 'agent', 'Kész.', ${roundAt})`
  yield* insertDecision("r-decide", "D-0002", "b")
  expect(yield* readTask("r-decide")).toStrictEqual([{
    status: "completed", last_updated_at: eventAt,
    result: {
      status: "decided",
      comments: [{ id: "c-r-decide-1", author: "agent", text: "Kész.", at: roundAt }],
      decision: {
        id: "D-0002", reviewId: "r-decide", reviewTitle: "Title", issueKey: "ISSUE-1", sessionId: "session",
        outcome: "accepted", optionLabel: "Label", note: "Note", at: eventAt, optionId: "b",
      },
    },
  }])
})))

it.effect("follow_task_on_owner_comment completes the working task only for an owner comment", () => inStore(Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* seedReview("r-comment")
  yield* seedTask("r-comment")
  yield* sql`INSERT INTO review_comment (review_id, n, author, text, at) VALUES ('r-comment', 1, 'agent', 'Agent.', ${roundAt})`
  expect((yield* readTask("r-comment")).map(({ status }) => status)).toStrictEqual(["working"])
  yield* sql`INSERT INTO review_comment (review_id, n, author, text, at) VALUES ('r-comment', 2, 'user', 'Owner.', ${eventAt})`
  expect(yield* readTask("r-comment")).toStrictEqual([{
    status: "completed", last_updated_at: eventAt,
    result: {
      status: "waiting-user",
      comments: [
        { id: "c-r-comment-1", author: "agent", text: "Agent.", at: roundAt },
        { id: "c-r-comment-2", author: "user", text: "Owner.", at: eventAt },
      ],
    },
  }])
})))

it.effect("follow_task_on_withdrawal completes the working task when the review is superseded", () => inStore(Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* seedReview("r-withdraw")
  yield* seedTask("r-withdraw")
  yield* sql`UPDATE review_lifecycle SET status = 'waiting-agent' WHERE review_id = 'r-withdraw'`
  expect((yield* readTask("r-withdraw")).map(({ status }) => status)).toStrictEqual(["working"])
  yield* sql`UPDATE review_lifecycle SET status = 'superseded', withdrawn_at = ${eventAt} WHERE review_id = 'r-withdraw'`
  expect(yield* readTask("r-withdraw"))
    .toStrictEqual([{ status: "completed", last_updated_at: eventAt, result: { status: "withdrawn" } }])
})))

it.effect("follow_task_on_new_round completes the working task when a later round arrives", () => inStore(Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* seedReview("r-round")
  yield* seedTask("r-round")
  yield* sql`INSERT INTO review_round (review_id, n, at, summary) VALUES ('r-round', 2, ${eventAt}, 'second')`
  yield* sql`INSERT INTO review_intake (review_id, n, page, content, media) VALUES ('r-round', 2, 'page', '{}', '{}')`
  expect(yield* readTask("r-round"))
    .toStrictEqual([{ status: "completed", last_updated_at: eventAt, result: { status: "waiting-user", comments: [] } }])
})))

it.effect("refuses a row whose foreign key names a missing review", () => inStore(Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const error = yield* Effect.flip(sql`INSERT INTO review_round (review_id, n, at, summary) VALUES ('missing', 1, ${roundAt}, '')`)
  expect(error.reason._tag).toBe("ConstraintError")
  expect(yield* sql`SELECT review_id FROM review_round`).toStrictEqual([])
})))
