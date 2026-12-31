import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { TFunction } from "@easter-review-desk/translations/translations"
import { decisionLabel, decisionNoteParts } from "@easter-review-desk/review-state/lib/decision-labels"
import { filterReviews, normalizeText } from "@easter-review-desk/review-state/lib/review-logic"
import type { DeskState, Review } from "@easter-review-desk/review-state/lib/types"

/** The decision log searches its identifier, item title, chosen option and note. */
function matchesDecision(decision: Decision, term: string, t: TFunction<"web">): boolean {
  const { id, reviewTitle, batch } = decision
  const optionLabel = decisionLabel(decision, t)
  const note = batch ? batch.notes.map(line => decisionNoteParts(line, t).join("")).join("\n") : decision.note
  return [id, reviewTitle, optionLabel, note].some((value) =>
    normalizeText(value).includes(term)
  )
}

/** One query over the items and the decisions. Accents and letter case do not count. */
export function searchAll(
  state: Pick<DeskState, "reviews" | "decisions">,
  query: string,
  t: TFunction<"web">
): { reviews: Review[]; decisions: Decision[] } {
  const term = normalizeText(query)
  if (!term) return { reviews: [], decisions: [] }
  return {
    reviews: filterReviews(state.reviews, { query }),
    decisions: state.decisions.filter((decision) =>
      matchesDecision(decision, term, t)
    ),
  }
}
