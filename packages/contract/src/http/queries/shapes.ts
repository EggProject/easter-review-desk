import { Schema } from "effect"
import { DecisionsSearchInput, DecisionsSearchResult } from "../../mcp/decisions-search.ts"
import { ReviewGetResult } from "../../mcp/review-get.ts"
import { Timestamp } from "../../mcp/wire-values.ts"

const { text, issue, outcome } = DecisionsSearchInput.fields
export const DecisionFilters = Schema.Struct({
  text, issue, outcome,
  from: Schema.optionalKey(Timestamp),
  to: Schema.optionalKey(Timestamp),
})
export type DecisionFilters = typeof DecisionFilters.Type

export const DecisionResults = DecisionsSearchResult.fields.structuredContent
export const SessionReviews = ReviewGetResult.fields.structuredContent.members[0]
