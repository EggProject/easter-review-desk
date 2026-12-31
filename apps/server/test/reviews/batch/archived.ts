import type { BatchSummary } from "@easter-review-desk/domain-schemas/batch-summary"
import { noOptionLabel, type Decision } from "@easter-review-desk/domain-schemas/decision"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { encodeMark } from "@easter-review-desk/review-operations/marks"
import { migrations } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { base, textItem } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { agentMark, firstNote, frames, ownMark, repeatedFrames, secondNote } from "./samples.ts"

const at = "2026-01-03T00:00:00.000Z"
const page = "Kosár, 1: fejléc"
const multiline = "Az első sor.\nA második: {{count}}, rendben."
const first = "A mező maradjon itt."
const mark = "A jelölés, változtatás kell: {{n}}."

export const originalBatch: BatchSummary = {
  ok: 24, change: 2,
  notes: [
    { page, width: 390, text: multiline },
    { page: "Admin page 1", width: 1280, text: first },
    { page: "Admin page 1", width: 1280, mark: 2, text: mark },
  ],
}

export const clearedBatch: BatchSummary = { ok: 1, change: 0, notes: [] }

// Historical data must not invoke handlers that already require the new column.
export const migrateThroughTen = migrate(migrations.filter(({ id }) => id <= 10))

const record = Effect.fnUntraced(function* (
  reviewId: string, round: number, content: UploadMeta,
  decision: Pick<Decision, "id" | "outcome" | "optionId" | "optionLabel" | "note">,
) {
  const sql = yield* SqlClient.SqlClient
  const { id, outcome, optionId, optionLabel, note } = decision
  if (round === 1) {
    yield* sql`INSERT INTO review_identity (id) VALUES (${reviewId})`
    yield* sql`
      INSERT INTO review_lifecycle (review_id, status, kind, title, issue_key, session_id, options)
      VALUES (${reviewId}, 'decided', ${content.kind}, ${base.title}, ${base.issueKey}, ${base.sessionId}, '[]')
    `
    yield* sql`
      INSERT INTO review_comment (review_id, n, author, text, at)
      VALUES (${reviewId}, 1, 'agent', 'A megjegyzés marad.', ${at})
    `
  }
  yield* sql`
    INSERT INTO review_round (review_id, n, at, summary, outcome, note)
    VALUES (${reviewId}, ${round}, ${at}, '', ${outcome}, ${note})
  `
  yield* sql`
    INSERT INTO review_intake (review_id, n, page, content, media)
    VALUES (${reviewId}, ${round}, ${base.page}, ${JSON.stringify(content)}, '{}')
  `
  yield* sql`
    INSERT INTO follow_task (task_id, review_id, n, title, created_at, last_updated_at)
    VALUES (${reviewId + ":" + String(round)}, ${reviewId}, ${round}, ${base.title}, ${at}, ${at})
  `
  // Let the actual old triggers link the round and write the task's decision copy.
  yield* sql`
    INSERT INTO review_decision (id, review_id, review_title, issue_key, session_id, outcome, option_id, option_label, note, at)
    VALUES (${id}, ${reviewId}, ${base.title}, ${base.issueKey}, ${base.sessionId}, ${outcome}, ${optionId ?? null},
      ${optionLabel}, ${note}, ${at})
  `
})

export const archiveOriginal = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const ordered = frames.toReversed().map(frame => frame.id === "frame-02" ? { ...frame, page } : frame)
  yield* record("batch", 1, { ...base, kind: "batch", frames: ordered, markers: [agentMark] }, {
    id: "D-0001", outcome: "accepted-with-changes", optionLabel: "24 rendben, 2 változtatás kell",
    note: `${page}, 390: ${multiline}\nAdmin page 1, 1280: ${first}\nAdmin page 1, 1280, 2. jelölés: ${mark}`,
  })
  yield* sql`
    INSERT INTO review_frame_result (review_id, round, frame_id, verdict, note) VALUES
    ${sql.csv(frames.map(({ id }, index) => {
      const note = [first, multiline][index]
      return sql`('batch', 1, ${id}, ${note ? "change" : "ok"}, ${note ?? null})`
    }))}
  `
  yield* sql`
    INSERT INTO review_mark (id, review_id, round, n, marker) VALUES
      ('owner', 'batch', 1, 2, ${encodeMark({ ...ownMark, id: "owner", n: 2, note: mark })}),
      ('agent', 'batch', 1, 3, ${encodeMark({ ...agentMark, id: "agent", n: 3 }, at)})
  `
})

export const archiveRepeatedFrames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* record("repeated", 1, { ...base, kind: "batch", frames: repeatedFrames, markers: [agentMark] }, {
    id: "D-0001", outcome: "accepted-with-changes", optionLabel: "0 rendben, 3 változtatás kell",
    note: [
      `First, 390.5: ${firstNote}`, `First, 390.5, 2. jelölés: ${ownMark.note}`,
      `Middle, 390: ${secondNote}`,
      `Last, 0: ${firstNote}`, `Last, 0, 2. jelölés: ${ownMark.note}`,
    ].join("\n"),
  })
  yield* sql`
    INSERT INTO review_frame_result (review_id, round, frame_id, verdict, note) VALUES
      ('repeated', 1, 'frame-01', 'change', ${firstNote}), ('repeated', 1, 'frame-02', 'change', ${secondNote})
  `
  yield* sql`
    INSERT INTO review_mark (id, review_id, round, n, marker)
    VALUES ('owner', 'repeated', 1, 2, ${encodeMark({ ...ownMark, id: "owner", n: 2 })})
  `
})

export const archiveOtherDecisions = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* record("clear", 1, { ...base, kind: "batch", frames: frames.slice(0, 1) }, {
    id: "D-0002", outcome: "accepted", optionLabel: "1 rendben, 0 változtatás kell", note: "",
  })
  yield* sql`INSERT INTO review_frame_result (review_id, round, frame_id, verdict) VALUES ('clear', 1, 'frame-01', 'ok')`
  yield* record("ordinary-1", 1, textItem, {
    id: "D-0003", outcome: "accepted", optionId: "choice", optionLabel: "24 rendben, 2 változtatás kell", note: multiline,
  })
  yield* record("ordinary-2", 1, textItem, {
    id: "D-0004", outcome: "rejected", optionLabel: noOptionLabel, note: "Marad.",
  })
  yield* record("ordinary-3", 1, textItem, {
    id: "D-0005", outcome: "accepted", optionLabel: "", note: "",
  })
})

export const archiveNextRound = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* record("batch", 2, { ...base, kind: "batch", frames: frames.slice(0, 2) }, {
    id: "D-0002", outcome: "accepted-with-changes", optionLabel: "1 rendben, 1 változtatás kell",
    note: "Admin page 1, 1280: Másik kör.\nAdmin page 1, 1280, 4. jelölés: Új.\nAdmin page 1, 1280, 5. jelölés: Utolsó.",
  })
  yield* sql`
    INSERT INTO review_frame_result (review_id, round, frame_id, verdict, note) VALUES
      ('batch', 2, 'frame-01', 'change', 'Másik kör.'), ('batch', 2, 'frame-02', 'ok', NULL)
  `
  yield* sql`
    INSERT INTO review_mark (id, review_id, round, n, marker) VALUES
      ('last', 'batch', 2, 5, ${encodeMark({ ...ownMark, id: "last", n: 5, note: "Utolsó." })}),
      ('next', 'batch', 2, 4, ${encodeMark({ ...ownMark, id: "next", n: 4, note: "Új." })})
  `
})
