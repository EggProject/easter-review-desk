import { BatchSummary } from "@easter-review-desk/domain-schemas/batch-summary"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import { DateTime, Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { writeTransaction } from "../../write-transaction.ts"
import { allocateDecisionId } from "../lifecycle/decision-id.ts"
import type { readOwnMarkRows } from "../marks/rows.ts"
import { BatchRefusal } from "./errors.ts"
import { readBatch } from "./read.ts"
import { writeFrameResult, type FrameResult } from "./results.ts"

const encodeBatch = Schema.encodeSync(Schema.fromJsonString(BatchSummary))

export function summarizeBatch(
  frames: readonly (FrameResult & { page: string; width: number })[],
  ownMarks: Effect.Success<ReturnType<typeof readOwnMarkRows>>,
): BatchSummary {
  const changed = frames.filter(({ verdict }) => verdict === "change")
  const notes = changed.flatMap(({ id, page, width, note }) => [
    ...(note === undefined ? [] : [{ page, width, text: note }]),
    ...ownMarks.filter(({ marker }) => marker.frameId === id)
      .map(({ marker }) => ({ page, width, mark: marker.n, text: marker.note })),
  ])
  return { ok: frames.length - changed.length, change: changed.length, notes }
}

export const finishBatch = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* writeTransaction(sql, Effect.gen(function* () {
    const { item, round, frames, ownMarks } = yield* readBatch(reviewId, true)
    const finalized = frames.flatMap(({ verdict, shot, ...frame }) =>
      verdict === undefined ? [] : [{ ...frame, verdict, width: shot.width }])
    if (finalized.length === 0 || finalized.length !== frames.length) {
      return yield* new BatchRefusal({ reason: "unreviewed" })
    }

    const batch = summarizeBatch(finalized, ownMarks)
    const outcome = batch.change ? "accepted-with-changes" : "accepted"

    const id = yield* allocateDecisionId()
    const at = DateTime.formatIso(yield* DateTime.now)
    // Saving derived verdicts freezes the result on the round linked by the intake decision trigger.
    for (const frame of finalized) yield* writeFrameResult(reviewId, round, frame)
    yield* sql`
      UPDATE review_round SET outcome = ${outcome}, note = '' WHERE review_id = ${reviewId} AND n = ${round}
    `
    yield* sql`
      INSERT INTO review_decision (id, review_id, review_title, issue_key, session_id, outcome, option_label, note, at, batch)
      VALUES (${id}, ${reviewId}, ${item.title}, ${item.issueKey}, ${item.sessionId}, ${outcome}, '', '', ${at}, ${encodeBatch(batch)})
    `
    const status = outcome === "accepted" ? "decided" : "waiting-agent"
    yield* sql`UPDATE review_lifecycle SET status = ${status} WHERE review_id = ${reviewId}`
    return {
      id, reviewId, reviewTitle: item.title, issueKey: item.issueKey, sessionId: item.sessionId,
      outcome, optionLabel: "", note: "", at, batch,
    } satisfies Decision
  }))
})
