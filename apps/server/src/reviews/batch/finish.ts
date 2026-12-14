import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { DateTime, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { allocateDecisionId } from "../lifecycle/decision-id.ts"
import { BatchRefusal } from "./errors.ts"
import { readBatch } from "./read.ts"
import { writeFrameResult } from "./results.ts"

export const finishBatch = Effect.fnUntraced(function* (reviewId: string) {
  const sql = yield* SqlClient.SqlClient
  return yield* sql.withTransaction(Effect.gen(function* () {
    const { item, round, frames, ownMarks } = yield* readBatch(reviewId, true)
    const finalized = frames.flatMap(({ verdict, ...frame }) => verdict === undefined ? [] : [{ ...frame, verdict }])
    if (finalized.length === 0 || finalized.length !== frames.length) {
      return yield* new BatchRefusal({ reason: "unreviewed" })
    }

    const changed = finalized.filter(({ verdict }) => verdict === "change")
    const outcome = changed.length ? "accepted-with-changes" : "accepted"
    const optionLabel = `${String(frames.length - changed.length)} rendben, ${String(changed.length)} változtatás kell`
    const note = changed.flatMap((frame) => {
      const place = `${frame.page}, ${String(frame.shot.width)}`
      return [
        ...(frame.note === undefined ? [] : [`${place}: ${frame.note}`]),
        ...ownMarks.filter(({ marker }) => marker.frameId === frame.id)
          .map(({ marker }) => `${place}, ${String(marker.n)}. jelölés: ${marker.note}`),
      ]
    }).join("\n")

    const id = yield* allocateDecisionId()
    const at = DateTime.formatIso(yield* DateTime.now)
    // Saving derived verdicts freezes the result on the round linked by the intake decision trigger.
    for (const frame of finalized) yield* writeFrameResult(reviewId, round, frame)
    yield* sql`
      UPDATE review_round SET outcome = ${outcome}, note = ${note} WHERE review_id = ${reviewId} AND n = ${round}
    `
    yield* sql`
      INSERT INTO review_decision (id, review_id, review_title, issue_key, session_id, outcome, option_label, note, at)
      VALUES (${id}, ${reviewId}, ${item.title}, ${item.issueKey}, ${item.sessionId}, ${outcome}, ${optionLabel}, ${note}, ${at})
    `
    const status = outcome === "accepted" ? "decided" : "waiting-agent"
    yield* sql`UPDATE review_lifecycle SET status = ${status} WHERE review_id = ${reviewId}`
    return {
      id, reviewId, reviewTitle: item.title, issueKey: item.issueKey, sessionId: item.sessionId,
      outcome, optionLabel, note, at,
    } satisfies Decision
  }))
})
