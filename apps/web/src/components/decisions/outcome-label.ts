import type { Outcome } from "@easter-review-desk-mcp/contract/domain/review"

const outcomes: Record<Outcome, string> = {
  accepted: "Elfogadva",
  "accepted-with-changes": "Elfogadva változtatással",
  rejected: "Elutasítva",
}

export function outcomeLabel(outcome: Outcome): string {
  return outcomes[outcome]
}
