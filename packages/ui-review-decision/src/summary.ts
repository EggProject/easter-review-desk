import type { Outcome, Review } from "@easter-review-desk/domain-schemas/review"
import { Schema } from "effect"

/**
 * The localized outcome labels the caller supplies: one for each value of
 * `Outcome`. The panel never adds text of its own.
 */
export const ReviewOutcomeLabels = Schema.Struct({
  accepted: Schema.NonEmptyString,
  "accepted-with-changes": Schema.NonEmptyString,
  rejected: Schema.NonEmptyString
})
export type ReviewOutcomeLabels = typeof ReviewOutcomeLabels.Type

/**
 * The localized label of a decision outcome.
 */
export function outcomeLabel(
  outcome: Outcome,
  labels: ReviewOutcomeLabels
): string {
  switch (outcome) {
    case "accepted":
      return labels.accepted
    case "accepted-with-changes":
      return labels["accepted-with-changes"]
    case "rejected":
      return labels.rejected
  }
}

/**
 * Why the server would refuse a decision request, or `undefined` when the
 * request is valid: `"kind"` for a batch review, `"option"` for a missing or
 * unknown option, `"note"` for a missing comment on a change or rejection.
 */
export type DecisionProblem = "kind" | "option" | "note" | undefined

export interface DecisionProblemInput {
  readonly outcome: Outcome
  readonly optionId?: string | undefined
  readonly note: string
}

/**
 * The server refuses the same cases, so a button is disabled exactly when the
 * server would refuse the decision it confirms.
 */
export function decisionProblem(
  review: Pick<Review, "kind" | "options">,
  input: DecisionProblemInput
): DecisionProblem {
  if (review.kind === "batch") return "kind"
  if (
    input.optionId !== undefined &&
    !review.options.some((option) => option.id === input.optionId)
  ) {
    return "option"
  }
  if (
    input.optionId === undefined &&
    review.options.length > 0 &&
    input.outcome === "accepted"
  ) {
    return "option"
  }
  if (input.outcome !== "accepted" && !input.note.trim()) return "note"
  return undefined
}
