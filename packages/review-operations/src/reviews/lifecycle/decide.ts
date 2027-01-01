import { noOptionLabel, type Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Outcome } from "@easter-review-desk/domain-schemas/review"
import type { DecisionRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { DateTime, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { writeTransaction } from "../../write-transaction.ts"
import { allocateDecisionId } from "./decision-id.ts"
import { LifecycleRefusal } from "./errors.ts"
import { readItem } from "./item.ts"

export const decisionOptionLabel = (outcome: Outcome, optionId: string | null | undefined, label: string): string =>
  outcome === "rejected" && optionId == null && label === "" ? noOptionLabel : label

export const decide = Effect.fnUntraced(function* (reviewId: string, { outcome, optionId, note }: DecisionRequest) {
  const sql = yield* SqlClient.SqlClient
  return yield* writeTransaction(sql, Effect.gen(function* () {
    const item = yield* readItem(reviewId)
    if (item.kind === "batch") return yield* new LifecycleRefusal({ reason: "kind" })
    const choice = item.options.find((option) => option.id === optionId)
    if (optionId !== undefined && choice === undefined) return yield* new LifecycleRefusal({ reason: "option" })
    if (optionId === undefined && item.options.length > 0 && outcome === "accepted") {
      return yield* new LifecycleRefusal({ reason: "option" })
    }
    if (outcome !== "accepted" && !note.trim()) return yield* new LifecycleRefusal({ reason: "note" })
    if (item.status !== "waiting-user") return yield* new LifecycleRefusal({ reason: "status" })

    const id = yield* allocateDecisionId()
    const at = DateTime.formatIso(yield* DateTime.now)
    const optionLabel = decisionOptionLabel(outcome, optionId, choice?.label ?? "")
    const [currentRound] = yield* sql`
      UPDATE review_round SET outcome = ${outcome}, note = ${note}
      WHERE review_id = ${reviewId} AND n = (SELECT MAX(n) FROM review_round WHERE review_id = ${reviewId})
      RETURNING n
    `
    if (currentRound === undefined) return yield* Effect.die(new Error(`Missing current round for ${reviewId}`))
    yield* sql`
      INSERT INTO review_decision (id, review_id, review_title, issue_key, session_id, outcome, option_id, option_label, note, at)
      VALUES (${id}, ${reviewId}, ${item.title}, ${item.issueKey}, ${item.sessionId}, ${outcome}, ${optionId ?? null}, ${optionLabel}, ${note}, ${at})
    `
    const status = outcome === "accepted" ? "decided" : "waiting-agent"
    yield* sql`UPDATE review_lifecycle SET status = ${status} WHERE review_id = ${reviewId}`
    return {
      id, reviewId, reviewTitle: item.title, issueKey: item.issueKey, sessionId: item.sessionId,
      outcome, ...(optionId === undefined ? {} : { optionId }), optionLabel, note, at,
    } satisfies Decision
  }))
})
