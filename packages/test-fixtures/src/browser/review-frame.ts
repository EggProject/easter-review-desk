import {
  Decision,
  isNoOptionRejection,
  noOptionLabel
} from "@easter-review-desk/domain-schemas/decision"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { Outcome, Review } from "@easter-review-desk/domain-schemas/review"
import type { Comment } from "@easter-review-desk/domain-schemas/review"
import { leaveResult } from "@easter-review-desk/review-state/lib/leave-guard"
import { AlertDialog } from "@easter-review-desk/ui-alert-dialog/alert-dialog"
import { ReviewFrame, ReviewFrameLayout, ReviewFramePopup, type ReviewFrameLabels } from "@easter-review-desk/ui-review-frame/review-frame"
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
  reviewExampleQueue,
  reviewExampleReview,
  reviewExampleViewerClass,
  reviewExampleViewerImageClass,
  ReviewExampleLabels
} from "./review-decisions.ts"

const ReviewSettings = Schema.Struct({
  layout: ReviewFrameLayout,
  popup: ReviewFramePopup,
  wideQuery: Schema.NonEmptyString,
  initialTab: Schema.Literals(["decision", "comments", "rounds", "facts"])
})

const EXAMPLE_DECISION_ID = "review-example-decision"
const EXAMPLE_COMMENT_PREFIX = "review-example-comment-"

const ReviewExampleProps = Schema.Struct({
  settings: ReviewSettings,
  paired: Schema.Boolean,
  initiallyReady: Schema.Boolean,
  labels: ReviewExampleLabels,
  review: Review,
  initialWide: Schema.Boolean
})

const ReviewExampleModel = Schema.Struct({
  review: Review,
  decision: Schema.optional(Decision),
  commentText: Schema.String,
  decisionNote: Schema.String,
  pending: Schema.NullOr(Review),
  ready: Schema.Boolean,
  wide: Schema.Boolean
})

const ReviewExampleMessage = UiSchema.TaggedEnum({
  OpenedReview: { reviewId: Schema.String },
  ChangedNote: { note: Schema.String },
  Ready: {},
  Stay: {},
  Discard: {},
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

const initialReview = (review: Review, wide: boolean, ready: boolean) => ({
  review, ready, commentText: "", decisionNote: "", pending: null, wide
})

const ReviewExample = Html.component({
  name: "ReviewExample",
  props: ReviewExampleProps,
  model: ReviewExampleModel,
  message: ReviewExampleMessage
}).make({
  init: ($) => initialReview($.props.review, $.props.initialWide, $.props.initiallyReady),
  update: {
    OpenedReview: ($, { reviewId }) => {
      const review = reviewExampleQueue.find((entry) => entry.id === reviewId)
      if (review === undefined || !$.props.paired) return $.model
      const hasNote = $.model.decisionNote.trim() || $.model.commentText.trim()
      return leaveResult([hasNote ? "note" : null], "screen") === "ask"
        ? $.evolve({ pending: review })
        : initialReview(review, $.model.wide, $.model.ready)
    },
    ChangedNote: ($, { note }) => $.evolve({ decisionNote: note }),
    Ready: ($) => $.evolve({ ready: true }),
    Stay: ($) => $.evolve({ pending: null }),
    Discard: ($) => $.model.pending === null ? $.model : initialReview($.model.pending, $.model.wide, $.model.ready),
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
  subscriptions: ({ props, model }) => [
    ...(model.ready ? [] : [
      HtmlSubscription.onCustomEvent("splash-removed", () => ReviewExampleMessage.Ready())
    ]),
    HtmlSubscription.onMediaQuery(
      props.settings.wideQuery,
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
    const lowerPanel = h.span.attr("data-example", "lower-panel").children(reviewExampleIssueTitle)
    const viewer = h.div.class(reviewExampleViewerClass).attr("data-example", "review-content").children(
      h.img
        .class(reviewExampleViewerImageClass)
        .attrs({
          src: reviewExampleImage,
          alt: "",
          width: "640",
          height: "360"
        }),
      h.props.paired ? AlertDialog(h, {
        props: {
          open: model.pending !== null,
          title: labels.leave.title,
          description: labels.leave.description,
          cancel: labels.leave.stay,
          confirm: labels.leave.discard
        },
        onEmit: {
          Cancelled: () => ReviewExampleMessage.Stay(),
          Confirmed: () => ReviewExampleMessage.Discard(),
          Settled: () => undefined
        }
      }) : undefined
    )
    return ReviewFrame(h, {
      review,
      reviews: h.props.paired ? reviewExampleQueue : [review],
      ...(h.props.paired ? { lowerPanel } : {}),
      wide: model.wide,
      layout: h.props.settings.layout,
      focusReady: model.ready,
      labels: frameLabels,
      formatPosition: (index, total) => formatReviewTemplate(labels.templates.position, { index, total }, labels.language),
      formatWaiting: () => labels.waitingZero,
      popup: h.props.settings.popup,
      children: viewer,
      panel: ReviewSidePanel(h, {
        review,
        labels: sidePanelLabels,
        initialTab: h.props.settings.initialTab,
        ...(decision === undefined ? {} : { decision }),
        ...(decisionSummary === undefined
          ? {}
          : { decisionSummary }),
        comments,
        commentText: model.commentText,
        rounds,
        facts,
        popup: h.props.settings.popup,
        formatComments: (total) =>
          formatReviewTab(labels.templates.comments, total, labels.language),
        formatRounds: (total) =>
          formatReviewTab(labels.templates.rounds, total, labels.language),
        onEmit: {
          SelectedTab: () => undefined,
          ChangedNote: ({ note }) => ReviewExampleMessage.ChangedNote({ note }),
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
        RequestedOpenReview: ({ reviewId }) => ReviewExampleMessage.OpenedReview({ reviewId }),
        // In the pair the first item is the return target of the second.
        RequestedBack: () => h.props.paired && review.id !== h.props.review.id
          ? ReviewExampleMessage.OpenedReview({ reviewId: h.props.review.id })
          : undefined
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
  const response = await fetch(new URL("/review-settings.json", root.ownerDocument.baseURI))
  if (!response.ok) throw new Error("Cannot load the review comparison settings")
  const settings = Schema.decodeUnknownSync(ReviewSettings)(await response.json())
  const labels = await reviewExampleLabels(language)
  const view = root.ownerDocument.defaultView
  const initialWide = view === null
    ? false
    : view.matchMedia(settings.wideQuery).matches
  return BrowserHost.mount(
    ReviewExample,
    {
      settings,
      initiallyReady: root.ownerDocument.getElementById("splash") === null,
      paired: new URL(root.ownerDocument.baseURI).searchParams.get("queue") === "pair",
      labels,
      review: reviewExampleReview,
      initialWide
    },
    root
  )
}
