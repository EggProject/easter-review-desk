import { Schema } from "effect"
import { BatchSummary } from "./batch-summary.ts"
import { Outcome } from "./review.ts"

export const Decision = Schema.Struct({
  id: Schema.String, reviewId: Schema.String, reviewTitle: Schema.String,
  issueKey: Schema.String, sessionId: Schema.String, outcome: Outcome,
  optionId: Schema.optional(Schema.String), optionLabel: Schema.String, note: Schema.String,
  at: Schema.String, batch: Schema.optionalKey(BatchSummary),
})
export type Decision = typeof Decision.Type

export const noOptionLabel = "no-option"

export function isNoOptionRejection(decision: Pick<Decision, "outcome" | "optionId" | "optionLabel">) {
  return decision.outcome === "rejected" && decision.optionId === undefined && decision.optionLabel === noOptionLabel
}
