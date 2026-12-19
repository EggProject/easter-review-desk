import { Schema } from "effect"
import { Decision } from "../../domain/decision.ts"
import { Marker } from "../../domain/mark.ts"
import { Frame, HtmlPane, Shot, Side } from "../../domain/media.ts"
import { Option, projectedPaneCount, TextReview } from "../../domain/review.ts"
import { DecisionsSearchInput, DecisionsSearchResult } from "../../mcp/decisions-search.ts"
import { ReviewGetResult } from "../../mcp/review-get.ts"
import { Timestamp } from "../../mcp/wire-values.ts"
import { ReviewKindSchema } from "../reviews/requests.ts"

const { text, issue, outcome } = DecisionsSearchInput.fields
export const DecisionFilters = Schema.Struct({
  text, issue, outcome,
  from: Schema.optionalKey(Timestamp),
  to: Schema.optionalKey(Timestamp),
})
export type DecisionFilters = typeof DecisionFilters.Type

export const DecisionResults = DecisionsSearchResult.fields.structuredContent
export const SessionReviews = ReviewGetResult.fields.structuredContent.members[0]

export const DecisionParams = Schema.Struct({ decisionId: Schema.NonEmptyString })

export const DecisionDetail = Schema.Struct({
  decision: Decision,
  round: Schema.Struct({
    n: Schema.Int.check(Schema.isGreaterThan(0)),
    question: Schema.String,
    kind: ReviewKindSchema,
    options: Schema.Array(Option),
    markers: Schema.Array(Marker),
    sides: Schema.optionalKey(Schema.Array(Side)),
    panes: Schema.optionalKey(Schema.Array(HtmlPane).check(projectedPaneCount)),
    current: Schema.optionalKey(Shot),
    src: Schema.optionalKey(Schema.String),
    before: Schema.optionalKey(TextReview.fields.before),
    after: Schema.optionalKey(TextReview.fields.after),
    frames: Schema.optionalKey(Schema.Array(Frame)),
  }),
})
