import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { filterReviews, normalizeText } from "@/lib/review-logic"
import type { DeskState, Review } from "@/lib/types"

/** The decision log searches its identifier, item title, chosen option and note. */
function matchesDecision(decision: Decision, term: string): boolean {
  const { id, reviewTitle, optionLabel, note } = decision
  return [id, reviewTitle, optionLabel, note].some((value) =>
    normalizeText(value).includes(term)
  )
}

/** One query over the items and the decisions. Accents and letter case do not count. */
export function searchAll(
  state: Pick<DeskState, "reviews" | "decisions">,
  query: string
): { reviews: Review[]; decisions: Decision[] } {
  const term = normalizeText(query)
  if (!term) return { reviews: [], decisions: [] }
  return {
    reviews: filterReviews(state.reviews, { query }),
    decisions: state.decisions.filter((decision) =>
      matchesDecision(decision, term)
    ),
  }
}
