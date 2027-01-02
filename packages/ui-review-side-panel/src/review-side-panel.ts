import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Outcome, Review } from "@easter-review-desk/domain-schemas/review"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsRoot,
  TabsTrigger
} from "@easter-review-desk/ui-tabs/tabs"
import {
  ReviewDecision,
  ReviewDecisionLabels,
  ReviewDecisionSummary
} from "@easter-review-desk/ui-review-decision/review-decision"
import {
  ReviewCommentEntry,
  ReviewComments,
  ReviewCommentsLabels,
  ReviewDetailsPopup,
  ReviewFacts,
  ReviewFactsFields,
  ReviewFactsLabels,
  ReviewRoundEntry,
  ReviewRounds,
  ReviewRoundsLabels
} from "@easter-review-desk/ui-review-details/review-details"

const CLASSES = {
  root: "review-desk-review-side-panel",
  list: "review-desk-review-side-panel-tabs",
  question: "review-desk-review-side-panel-question",
  decision: "review-desk-review-side-panel-decision",
  facts: "review-desk-review-side-panel-facts"
} as const

const TAB_DECISION = "decision"
const TAB_COMMENTS = "comments"
const TAB_ROUNDS = "rounds"
const TAB_FACTS = "facts"

/**
 * The four tabs of the review side panel, in their display order.
 */
export const ReviewSidePanelTab = Schema.Literals([
  TAB_DECISION,
  TAB_COMMENTS,
  TAB_ROUNDS,
  TAB_FACTS
])
export type ReviewSidePanelTab = typeof ReviewSidePanelTab.Type

/**
 * The localized fixed tab labels. The two dynamic labels with their counts
 * come from the caller's formatters.
 */
export const ReviewSidePanelTabLabels = Schema.Struct({
  decision: Schema.NonEmptyString,
  facts: Schema.NonEmptyString
})
export type ReviewSidePanelTabLabels = typeof ReviewSidePanelTabLabels.Type

/**
 * Every localized text the caller supplies to the side panel: the fixed tab
 * labels, the decision labels and status fallback, and the labels of the
 * comments, rounds and facts panels. The package carries no translations.
 */
export const ReviewSidePanelLabels = Schema.Struct({
  tabs: ReviewSidePanelTabLabels,
  decision: ReviewDecisionLabels,
  statusLabel: Schema.NonEmptyString,
  comments: ReviewCommentsLabels,
  rounds: ReviewRoundsLabels,
  facts: ReviewFactsLabels
})
export type ReviewSidePanelLabels = typeof ReviewSidePanelLabels.Type

/**
 * The screen operations and edits the side panel reports to its parent:
 * another tab was selected, the decision note changed, a decision was requested, the comment text
 * changed, or the trimmed comment was submitted. The panel starts no request
 * and clears no text itself.
 */
export const ReviewSidePanelEvents = UiSchema.TaggedEnum({
  SelectedTab: { tab: ReviewSidePanelTab },
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  },
  ChangedNote: { note: Schema.String },
  ChangedComment: { text: Schema.String },
  RequestedComment: { text: Schema.String }
})
export type ReviewSidePanelEvents = typeof ReviewSidePanelEvents.Type

const CountedTab = Schema.Tuple([Schema.String, Schema.NonEmptyString, Schema.String])

const ReviewSidePanelResolvedTabs = Schema.Struct({
  decision: Schema.NonEmptyString,
  comments: CountedTab,
  rounds: CountedTab,
  facts: Schema.NonEmptyString
})

const ReviewSidePanelShellProps = Schema.Struct({
  review: Review,
  labels: ReviewSidePanelLabels,
  tabs: ReviewSidePanelResolvedTabs,
  initialTab: ReviewSidePanelTab,
  decision: Schema.optional(Decision),
  summary: Schema.optional(ReviewDecisionSummary),
  decisionSending: Schema.optional(Schema.Boolean),
  decisionBlocked: Schema.optional(Schema.Boolean),
  comments: Schema.Array(ReviewCommentEntry),
  commentText: Schema.String,
  commentSending: Schema.optional(Schema.Boolean),
  rounds: Schema.Array(ReviewRoundEntry),
  facts: ReviewFactsFields,
  popup: Schema.optional(ReviewDetailsPopup),
  hasDecisionSlot: Schema.Boolean
})
type ReviewSidePanelShellProps = typeof ReviewSidePanelShellProps.Type

const ReviewSidePanelModel = Schema.Struct({
  tab: ReviewSidePanelTab
})

const ReviewSidePanelShell = Html.component({
  name: "ReviewSidePanel",
  props: ReviewSidePanelShellProps,
  model: ReviewSidePanelModel,
  message: ReviewSidePanelEvents,
  events: ReviewSidePanelEvents,
  slots: ["decisionContent"],
  restore: false
}).make({
  init: ($) => $.set({ tab: $.props.initialTab }),
  update: {
    SelectedTab: ($, { tab }) =>
      $.evolve({ tab }).emit(ReviewSidePanelEvents.SelectedTab({ tab })),
    RequestedDecision: ($, { outcome, note, optionId }) =>
      $.emit(
        ReviewSidePanelEvents.RequestedDecision({
          outcome,
          note,
          ...(optionId === undefined ? {} : { optionId })
        })
      ),
    ChangedNote: ($, { note }) => $.emit(ReviewSidePanelEvents.ChangedNote({ note })),
    ChangedComment: ($, { text }) =>
      $.emit(ReviewSidePanelEvents.ChangedComment({ text })),
    RequestedComment: ($, { text }) =>
      $.emit(ReviewSidePanelEvents.RequestedComment({ text }))
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const tabs = props.tabs
    // Keep the label as one flex item and the localized count as its own text run.
    const countedTab = ([prefix, total, suffix]: typeof CountedTab.Type) =>
      h.span.children(prefix, h.span.children(total), suffix)
    const review = props.review
    return Tabs(h, {
      props: {
        value: model.tab,
        tabs: [
          { value: TAB_DECISION, keepMounted: true },
          { value: TAB_COMMENTS, keepMounted: true },
          { value: TAB_ROUNDS },
          { value: TAB_FACTS }
        ]
      },
      onEmit: {
        Selected: ({ value }) => {
          const tab = ReviewSidePanelTab.literals.find(
            (entry) => entry === value
          )
          return tab === undefined
            ? undefined
            : ReviewSidePanelEvents.SelectedTab({ tab })
        }
      },
      view: (tabsView) =>
        tabsView.root(TabsRoot(h).class(CLASSES.root)).children(
          tabsView
            .list(TabsList(h).class(CLASSES.list))
            .children(
              tabsView
                .tab({ element: TabsTrigger(h), value: TAB_DECISION })
                .children(tabs.decision),
              tabsView
                .tab({ element: TabsTrigger(h), value: TAB_COMMENTS })
                .children(countedTab(tabs.comments)),
              tabsView
                .tab({ element: TabsTrigger(h), value: TAB_ROUNDS })
                .children(countedTab(tabs.rounds)),
              tabsView
                .tab({ element: TabsTrigger(h), value: TAB_FACTS })
                .children(tabs.facts)
            ),
          tabsView
            .panel({ element: TabsContent(h), value: TAB_DECISION })
            ?.class(CLASSES.decision)
            .children(
              h.p.class(CLASSES.question).children(review.question),
              props.hasDecisionSlot
                ? h.slots.decisionContent
                : ReviewDecision(h, {
                    props: {
                      review,
                      labels: labels.decision,
                      statusLabel: labels.statusLabel,
                      ...(props.decision === undefined
                        ? {}
                        : { decision: props.decision }),
                      ...(props.summary === undefined
                        ? {}
                        : { summary: props.summary }),
                      ...(props.decisionSending === undefined
                        ? {}
                        : { sending: props.decisionSending }),
                      ...(props.decisionBlocked === undefined
                        ? {}
                        : { blocked: props.decisionBlocked })
                    },
                    onEmit: {
                      ChangedNote: ({ note }) => ReviewSidePanelEvents.ChangedNote({ note }),
                      RequestedDecision: ({ outcome, note, optionId }) =>
                        ReviewSidePanelEvents.RequestedDecision({
                          outcome,
                          note,
                          ...(optionId === undefined ? {} : { optionId })
                        })
                    }
                  })
            ),
          tabsView
            .panel({ element: TabsContent(h), value: TAB_COMMENTS })
            ?.children(
              ReviewComments(h, {
                props: {
                  comments: props.comments,
                  labels: labels.comments,
                  text: props.commentText,
                  ...(props.commentSending === undefined
                    ? {}
                    : { sending: props.commentSending }),
                  ...(props.popup === undefined
                    ? {}
                    : { popup: props.popup })
                },
                onEmit: {
                  ChangedComment: ({ text }) =>
                    ReviewSidePanelEvents.ChangedComment({ text }),
                  RequestedComment: ({ text }) =>
                    ReviewSidePanelEvents.RequestedComment({ text })
                }
              })
            ),
          tabsView
            .panel({ element: TabsContent(h), value: TAB_ROUNDS })
            ?.children(
              ReviewRounds(h, {
                rounds: props.rounds,
                labels: labels.rounds
              })
            ),
          tabsView
            .panel({ element: TabsContent(h), value: TAB_FACTS })
            ?.children(
              h.div.class(CLASSES.facts).children(
                ReviewFacts(h, { ...props.facts, labels: labels.facts })
              )
            )
        )
    })
  }
})

/**
 * The options of the review side panel. The caller supplies the displayed
 * review, the tab labels and every other localized label, the initially
 * selected tab (`config.reviewTab`), the decision state and its optional
 * summary and flags, the comment entries and controlled comment text, the
 * round entries, the facts fields and the optional tooltip popup. The two
 * formatters build the full localized comments and rounds tab labels from the
 * entry counts, such as `Comments (3)`, without markup. `decisionSlot`, when
 * given, replaces the shared `ReviewDecision` under the review question, as
 * the batch screen does. `onEmit` receives the typed events; the panel starts
 * no network request.
 */
export interface ReviewSidePanelOptions<Msg, R = never> {
  readonly review: Review
  readonly labels: ReviewSidePanelLabels
  readonly initialTab: ReviewSidePanelTab
  readonly decision?: Decision | undefined
  readonly decisionSummary?: ReviewDecisionSummary | undefined
  readonly decisionSending?: boolean | undefined
  readonly decisionBlocked?: boolean | undefined
  readonly comments: ReadonlyArray<ReviewCommentEntry>
  readonly commentText: string
  readonly commentSending?: boolean | undefined
  readonly rounds: ReadonlyArray<ReviewRoundEntry>
  readonly facts: ReviewFactsFields
  readonly popup?: ReviewDetailsPopup | undefined
  /** Formats the full comments tab label from the comment count. */
  readonly formatComments: (total: number) => typeof CountedTab.Type
  /** Formats the full rounds tab label from the round count. */
  readonly formatRounds: (total: number) => typeof CountedTab.Type
  readonly decisionSlot?: View.Input<Msg, R> | undefined
  readonly onEmit?:
    | View.Child.Options<
      ReviewSidePanelShellProps,
      ReviewSidePanelEvents,
      NoInfer<Msg>
    >["onEmit"]
    | undefined
}

/**
 * The side panel of one review: the decision, comments, rounds and facts
 * tabs built with the shared `Tabs`, the finished `ReviewDecision` and the
 * public `ReviewComments`, `ReviewRounds` and `ReviewFacts` entries of
 * `@easter-review-desk/ui-review-details`. The decision and comments panels
 * stay mounted while hidden, so the decision note, the selected draft option
 * and the controlled comment field keep their state across tab switches. The
 * panel reports tab changes and every edit or request as typed
 * `ReviewSidePanelEvents`; the parent records decisions and comments.
 */
export const ReviewSidePanel = <Msg, R = never>(
  h: Html.H<Msg>,
  options: ReviewSidePanelOptions<Msg, R>
) => {
  const props: ReviewSidePanelShellProps = {
    review: options.review,
    labels: options.labels,
    tabs: {
      decision: options.labels.tabs.decision,
      comments: options.formatComments(options.comments.length),
      rounds: options.formatRounds(options.rounds.length),
      facts: options.labels.tabs.facts
    },
    initialTab: options.initialTab,
    ...(options.decision === undefined
      ? {}
      : { decision: options.decision }),
    ...(options.decisionSummary === undefined
      ? {}
      : { summary: options.decisionSummary }),
    ...(options.decisionSending === undefined
      ? {}
      : { decisionSending: options.decisionSending }),
    ...(options.decisionBlocked === undefined
      ? {}
      : { decisionBlocked: options.decisionBlocked }),
    comments: options.comments,
    commentText: options.commentText,
    ...(options.commentSending === undefined
      ? {}
      : { commentSending: options.commentSending }),
    rounds: options.rounds,
    facts: options.facts,
    ...(options.popup === undefined ? {} : { popup: options.popup }),
    hasDecisionSlot: options.decisionSlot !== undefined
  }
  return ReviewSidePanelShell(h, {
    props,
    ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit }),
    ...(options.decisionSlot === undefined
      ? {}
      : { slots: { decisionContent: options.decisionSlot } })
  })
}
