import { Schema } from "effect"
import { Outcome } from "../domain/review.ts"
import { DecisionRow } from "./decision-row.ts"
import { callToolResult } from "./tool-result.ts"
import { Timestamp } from "./wire-values.ts"

const Period = Schema.Struct({ from: Schema.optionalKey(Timestamp), to: Schema.optionalKey(Timestamp) })
export const DecisionsSearchInput = Schema.Struct({
  text: Schema.optionalKey(Schema.String),
  issue: Schema.optionalKey(Schema.String),
  outcome: Schema.optionalKey(Outcome),
  period: Schema.optionalKey(Period),
})
export type DecisionsSearchInput = typeof DecisionsSearchInput.Type

export const DecisionsSearchResult = callToolResult(Schema.Struct({ decisions: Schema.Array(DecisionRow) }))
export type DecisionsSearchResult = typeof DecisionsSearchResult.Type
