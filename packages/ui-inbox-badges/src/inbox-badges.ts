import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { reviewWarnings } from "@easter-review-desk/review-state/lib/review-view"
import { Badge } from "@easter-review-desk/ui-badge/badge"

const BADGES_CLASS = "review-desk-inbox-badges"
const FILTER_CLASS = "review-desk-inbox-badges-filter"
const FILTER_VARIANT = "outline"

/**
 * The localized texts the caller supplies to the inbox badges. The package
 * carries no translations. `round` is needed when the review has more than
 * one round, already formatted with the latest round number.
 */
export const InboxBadgesLabels = Schema.Struct({
  kind: Schema.NonEmptyString,
  filterIssue: Schema.NonEmptyString,
  filterSession: Schema.NonEmptyString,
  waiting: Schema.NonEmptyString,
  round: Schema.optional(Schema.NonEmptyString),
  status: Schema.NonEmptyString,
  mismatch: Schema.NonEmptyString
})
export type InboxBadgesLabels = typeof InboxBadgesLabels.Type

export const InboxBadgesProps = Schema.Struct({
  review: Review,
  labels: InboxBadgesLabels,
  interactive: Schema.optional(Schema.Boolean)
})
export type InboxBadgesProps = typeof InboxBadgesProps.Type

/**
 * The filter intents of the interactive issue and session badges. The parent
 * applies the filter; the badges start no request themselves.
 */
export const InboxBadgesEvents = UiSchema.TaggedEnum({
  RequestedIssueFilter: { issueKey: Schema.String },
  RequestedSessionFilter: { sessionId: Schema.String }
})
export type InboxBadgesEvents = typeof InboxBadgesEvents.Type

const InboxBadgesMessage = UiSchema.TaggedEnum({
  RequestedIssueFilter: { issueKey: Schema.String },
  RequestedSessionFilter: { sessionId: Schema.String }
})

/**
 * The state badges of one inbox review: the kind, issue, session, waiting
 * time, latest round, status and width mismatch, in that order. The caller
 * supplies every localized label. When `interactive` is true the issue and
 * session badges are buttons that report the filter intent; otherwise they
 * are static labels.
 */
export const InboxBadges = Html.component({
  name: "InboxBadges",
  props: InboxBadgesProps,
  model: Schema.Struct({}),
  message: InboxBadgesMessage,
  events: InboxBadgesEvents
}).make({
  init: ($) => $.set({}),
  update: {
    RequestedIssueFilter: ($, { issueKey }) =>
      $.emit(InboxBadgesEvents.RequestedIssueFilter({ issueKey })),
    RequestedSessionFilter: ($, { sessionId }) =>
      $.emit(InboxBadgesEvents.RequestedSessionFilter({ sessionId }))
  },
  view: (h) => {
    const review = h.props.review
    const labels = h.props.labels
    const interactive = h.props.interactive === true
    const latestRound = review.rounds.at(-1)
    const mismatch = reviewWarnings(review).mismatch
    return h.div.class(BADGES_CLASS).children(
      Badge(h, "secondary").children(labels.kind),
      interactive
        ? h.button
            .attr("type", "button")
            .class(
              "review-desk-badge",
              FILTER_CLASS
            )
            .attr("data-slot", "badge")
            .attr("data-variant", FILTER_VARIANT)
            .attr("aria-label", labels.filterIssue)
            .on(
              "click",
              InboxBadgesMessage.RequestedIssueFilter({
                issueKey: review.issueKey
              })
            )
            .children(review.issueKey)
        : Badge(h, FILTER_VARIANT).children(review.issueKey),
      interactive
        ? h.button
            .attr("type", "button")
            .class(
              "review-desk-badge",
              FILTER_CLASS
            )
            .attr("data-slot", "badge")
            .attr("data-variant", FILTER_VARIANT)
            .attr("aria-label", labels.filterSession)
            .on(
              "click",
              InboxBadgesMessage.RequestedSessionFilter({
                sessionId: review.sessionId
              })
            )
            .children(review.sessionId)
        : Badge(h, FILTER_VARIANT).children(review.sessionId),
      Badge(h, FILTER_VARIANT).children(labels.waiting),
      review.rounds.length > 1 && latestRound !== undefined &&
          labels.round !== undefined
        ? Badge(h, FILTER_VARIANT).children(labels.round)
        : undefined,
      review.status !== "waiting-user"
        ? Badge(h, "secondary").children(labels.status)
        : undefined,
      mismatch
        ? Badge(h, "destructive").children(labels.mismatch)
        : undefined
    )
  }
})
