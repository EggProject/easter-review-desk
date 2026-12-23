import type { Decision } from "@easter-review-desk/contract/domain/decision"
import { fillDecisionLabels, type DecisionLabels } from "@easter-review-desk/contract/domain/decision-labels"

const summary = "{{ok}} rendben, {{count}} változtatás kell"

export const labels: DecisionLabels = {
  language: "hu",
  noOption: "Egyik sem",
  batch: { one: summary, other: summary },
  mark: "{{n}}. jelölés",
}

export function mcpDecision(decision: Decision) {
  return { ...decision, ...fillDecisionLabels(decision, labels) }
}
