import { Schema } from "effect"
import { BatchSummary } from "@easter-review-desk/domain-schemas/batch-summary"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { EncodedDecisionLabels } from "@easter-review-desk/domain-schemas/decision-labels"
import { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Frame, HtmlPane, Shot, Side } from "@easter-review-desk/domain-schemas/media"
import { Option, projectedPaneCount, TextReview } from "@easter-review-desk/domain-schemas/review"
import { decisionRowFields, decisionSearchFields } from "@easter-review-desk/domain-schemas/decision-query"
import { ReviewList } from "@easter-review-desk/domain-schemas/review-list"
import { Timestamp } from "@easter-review-desk/domain-schemas/timestamp"
import { ReviewKindSchema } from "../reviews/requests.ts"

export const DecisionFilters = Schema.Struct({
  ...decisionSearchFields,
  labels: Schema.optionalKey(EncodedDecisionLabels),
  from: Schema.optionalKey(Timestamp),
  to: Schema.optionalKey(Timestamp),
})
export type DecisionFilters = typeof DecisionFilters.Type

export const DecisionResults = Schema.Struct({
  decisions: Schema.Array(Schema.Struct({ ...decisionRowFields, batch: Schema.optionalKey(BatchSummary) })),
})
export const SessionReviews = ReviewList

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
