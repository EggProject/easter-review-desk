import { Schema } from "effect"
import { decisionSearchFields } from "@easter-review-desk/domain-schemas/decision-query"
import { DecisionRow } from "./decision-row.ts"
import { callToolResult } from "./tool-result.ts"
import { Timestamp } from "./wire-values.ts"

const Period = Schema.Struct({ from: Schema.optionalKey(Timestamp), to: Schema.optionalKey(Timestamp) })
export const DecisionsSearchInput = Schema.Struct({
  ...decisionSearchFields,
  period: Schema.optionalKey(Period),
})
export type DecisionsSearchInput = typeof DecisionsSearchInput.Type

export const DecisionsSearchResult = callToolResult(Schema.Struct({ decisions: Schema.Array(DecisionRow) }))
export type DecisionsSearchResult = typeof DecisionsSearchResult.Type
