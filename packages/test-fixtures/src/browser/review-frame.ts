import {
  Decision,
  isNoOptionRejection,
  noOptionLabel
} from "@easter-review-desk/domain-schemas/decision"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { Outcome, Review } from "@easter-review-desk/domain-schemas/review"
import type { Comment } from "@easter-review-desk/domain-schemas/review"
import { ReviewFrame } from "@easter-review-desk/ui-review-frame/review-frame"
import type {
  ReviewFrameLabels,
  ReviewFrameLayout
} from "@easter-review-desk/ui-review-frame/review-frame"
import { ReviewSidePanel } from "@easter-review-desk/ui-review-side-panel/review-side-panel"
import type { ReviewSidePanelLabels } from "@easter-review-desk/ui-review-side-panel/review-side-panel"
import type { ReviewDecisionSummary } from "@easter-review-desk/ui-review-decision/review-decision"
import type {
  ReviewCommentEntry,
  ReviewFactsFields,
  ReviewRoundEntry
} from "@easter-review-desk/ui-review-details/review-details"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html, HtmlSubscription } from "effect/ui/html"
import {
  formatReviewTemplate,
  formatReviewTab,
  reviewExampleImage,
  reviewExampleIssueTitle,
  reviewExampleLabels,
  reviewExampleNow,
  reviewExampleReview,
  reviewExampleViewerClass,
  reviewExampleViewerImageClass,
  ReviewExampleLabels
} from "./review-decisions.ts"

// Mirrors the web application settings for the comparison sample:
// apps/web/config.json review, nested, popup and reviewTab, and the
// (min-width: 900px) layout breakpoint of useWideLayout.
const reviewExampleFrameLayout: ReviewFrameLayout = {
  viewerPct: 68,
  viewerMinPct: 28,
  sideMinPx: 210,
  upperPct: 55,
  upperMinPct: 20
}
const reviewExamplePopup = { sideOffset: 4, alignOffset: 0 }
const reviewExampleWideQuery = "(min-width: 900px)"
const reviewExampleInitialTab = "decision"

const EXAMPLE_DECISION_ID = "review-example-decision"
const EXAMPLE_COMMENT_PREFIX = "review-example-comment-"

const ReviewExampleProps = Schema.Struct({
  labels: ReviewExampleLabels,
  review: Review,
  initialWide: Schema.Boolean
})

const ReviewExampleModel = Schema.Struct({
  review: Review,
  decision: Schema.optional(Decision),
  commentText: Schema.String,
  wide: Schema.Boolean
})

const ReviewExampleMessage = UiSchema.TaggedEnum({
  ChangedWide: { wide: Schema.Boolean },
  ChangedComment: { text: Schema.String },
  RequestedComment: { text: Schema.String },
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  }
})

function buildExampleDecision(
  review: Review,
  outcome: Outcome,
  note: string,
  optionId: string | undefined
): Decision {
  const option = outcome === "rejected"
    ? undefined
    : review.options.find((entry) => entry.id === optionId)
  return {
    id: EXAMPLE_DECISION_ID,
    reviewId: review.id,
    reviewTitle: review.title,
    issueKey: review.issueKey,
    sessionId: review.sessionId,
    outcome,
    ...(option === undefined ? {} : { optionId: option.id }),
    optionLabel: option === undefined ? noOptionLabel : option.label,
    note,
    at: reviewExampleNow
  }
}

function applyExampleDecision(review: Review, decision: Decision): Review {
  return {
    ...review,
    status: decision.outcome === "accepted" ? "decided" : "waiting-agent",
    decisionId: decision.id,
    rounds: review.rounds.map((round, index) =>
      index === review.rounds.length - 1
        ? {
            ...round,
            outcome: decision.outcome,
            note: decision.note
          }
        : round
    )
  }
}

const ReviewExample = Html.component({
  name: "ReviewExample",
  props: ReviewExampleProps,
  model: ReviewExampleModel,
  message: ReviewExampleMessage
}).make({
  init: ($) => ({
    review: $.props.review,
    commentText: "",
    wide: $.props.initialWide
  }),
  update: {
    ChangedWide: ($, { wide }) =>
      wide === $.model.wide ? $.model : $.evolve({ wide }),
    ChangedComment: ($, { text }) => $.evolve({ commentText: text }),
    RequestedComment: ($, { text }) => {
      const review = $.model.review
      const comment: Comment = {
        id: EXAMPLE_COMMENT_PREFIX + String(review.comments.length + 1),
        author: "user",
        text,
        at: reviewExampleNow
      }
      return $.evolve({
        review: {
          ...review,
          comments: [...review.comments, comment]
        },
        commentText: ""
      })
    },
    RequestedDecision: ($, { outcome, note, optionId }) => {
      const review = $.model.review
      if ($.model.decision !== undefined || review.status !== "waiting-user") {
        return $.model
      }
      const decision = buildExampleDecision(review, outcome, note, optionId)
      return $.evolve({
        review: applyExampleDecision(review, decision),
        decision
      })
    }
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery(
      reviewExampleWideQuery,
      (wide) => ReviewExampleMessage.ChangedWide({ wide })
    )
  ],
  view: (h, model) => {
    const labels = h.props.labels
    const review = model.review
    const decision = model.decision
    const statusLabel = labels.statuses[review.status]
    const frameLabels: ReviewFrameLabels = {
      ...labels.frame,
      kind: labels.kindSingle,
      status: statusLabel
    }
    const sidePanelLabels: ReviewSidePanelLabels = {
      ...labels.sidePanel,
      statusLabel
    }
    const comments: ReadonlyArray<ReviewCommentEntry> = review.comments.map(
      (comment) => ({
        id: comment.id,
        author: comment.author,
        text: comment.text,
        at: comment.at,
        waiting: labels.now
      })
    )
    const rounds: ReadonlyArray<ReviewRoundEntry> = review.rounds.map(
      (round) => {
        const roundDecision: ReviewRoundEntry["decision"] =
          round.outcome === undefined
            ? undefined
            : {
                label: labels.sidePanel.decision.outcomes[round.outcome],
                notes: round.note ? [round.note] : []
              }
        return {
          n: round.n,
          title: formatReviewTemplate(
            labels.templates.round,
            { n: round.n },
            labels.language
          ),
          sent: labels.sentNow,
          summary: round.summary,
          ...(roundDecision === undefined ? {} : { decision: roundDecision })
        }
      }
    )
    const facts: ReviewFactsFields = {
      issueKey: review.issueKey,
      issueTitle: reviewExampleIssueTitle,
      sessionId: review.sessionId,
      page: review.page,
      tags: review.tags,
      received: labels.now
    }
    const decisionSummary: ReviewDecisionSummary | undefined =
      decision === undefined
        ? undefined
        : {
            choice: isNoOptionRejection(decision)
              ? labels.noOption
              : decision.optionLabel,
            notes: decision.note ? [decision.note] : [],
            waiting: labels.now
          }
    const viewer = h.div.class(reviewExampleViewerClass).children(
      h.img
        .class(reviewExampleViewerImageClass)
        .attrs({
          src: reviewExampleImage,
          alt: "",
          width: "640",
          height: "360"
        })
    )
    return ReviewFrame(h, {
      review,
      reviews: [review],
      wide: model.wide,
      layout: reviewExampleFrameLayout,
      labels: frameLabels,
      formatPosition: () => labels.positionOne,
      formatWaiting: () => labels.waitingZero,
      popup: reviewExamplePopup,
      children: viewer,
      panel: ReviewSidePanel(h, {
        review,
        labels: sidePanelLabels,
        initialTab: reviewExampleInitialTab,
        ...(decision === undefined ? {} : { decision }),
        ...(decisionSummary === undefined
          ? {}
          : { decisionSummary }),
        comments,
        commentText: model.commentText,
        rounds,
        facts,
        popup: reviewExamplePopup,
        formatComments: (total) =>
          formatReviewTab(labels.templates.comments, total, labels.language),
        formatRounds: (total) =>
          formatReviewTab(labels.templates.rounds, total, labels.language),
        onEmit: {
          SelectedTab: () => undefined,
          RequestedDecision: ({ outcome, note, optionId }) =>
            ReviewExampleMessage.RequestedDecision({
              outcome,
              note,
              ...(optionId === undefined ? {} : { optionId })
            }),
          ChangedComment: ({ text }) =>
            ReviewExampleMessage.ChangedComment({ text }),
          RequestedComment: ({ text }) =>
            ReviewExampleMessage.RequestedComment({ text })
        }
      }),
      onEmit: {
        RequestedOpenReview: () => undefined,
        RequestedBack: () => undefined
      }
    })
  }
})

/**
 * Builds the Effect UI comparison sample of the five review controls: the
 * real `ReviewFrame` around the real `ReviewSidePanel`, with the sample
 * review, its local comments and decisions, and the wide-layout media query
 * subscription. It returns the mount layer without running it.
 */
export async function reviewExample(language: Language, root: HTMLElement) {
  const labels = await reviewExampleLabels(language)
  const view = root.ownerDocument.defaultView
  const initialWide = view === null
    ? false
    : view.matchMedia(reviewExampleWideQuery).matches
  return BrowserHost.mount(
    ReviewExample,
    {
      labels,
      review: reviewExampleReview,
      initialWide
    },
    root
  )
}
