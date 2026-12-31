import { Schema } from "effect"
import { decisionRowFields } from "@easter-review-desk/domain-schemas/decision-query"

export const DecisionRow = Schema.Struct(decisionRowFields)
export type DecisionRow = typeof DecisionRow.Type
