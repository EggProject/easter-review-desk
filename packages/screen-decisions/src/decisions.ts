import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { DialogDismissReason } from "effect/ui/kit"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import { decisionThumbnail } from "@easter-review-desk/review-state/components/decisions/decision-thumbnail"
import { ArchivedThumbnailSvg } from "@easter-review-desk/ui-archived-thumbnail/archived-thumbnail"
import {
  DecisionSheet,
  DecisionSheetLabels,
  DecisionSheetText
} from "@easter-review-desk/ui-decision-sheet/decision-sheet"
import {
  DecisionsTable,
  DecisionsTableLabels,
  DecisionsTableRow
} from "@easter-review-desk/ui-decisions-table/decisions-table"
import {
  allDecisions,
  DecisionsFilter,
  DecisionsIssueOption,
  DecisionsOutcome,
  DecisionsToolbar,
  DecisionsToolbarLabels,
  DecisionsToolbarSelect
} from "@easter-review-desk/ui-decisions-toolbar/decisions-toolbar"

const CLASSES = {
  root: "review-desk-screen-decisions"
} as const

/**
 * The localized labels of the whole decisions screen: its region name, the
 * toolbar, the table and the details sheet. The package carries no
 * translations.
 */
export const DecisionsScreenLabels = Schema.Struct({
  screen: Schema.NonEmptyString,
  toolbar: DecisionsToolbarLabels,
  table: DecisionsTableLabels,
  sheet: DecisionSheetLabels
})
export type DecisionsScreenLabels = typeof DecisionsScreenLabels.Type

/**
 * The selected archived decision the parent shows in the details sheet. The
 * parent owns whether the sheet is open and the detail it loaded; the screen
 * prepares the localized choice line and note lines from the supplied text.
 */
export const DecisionsScreenSelection = Schema.Struct({
  open: Schema.Boolean,
  detail: DecisionDetail,
  text: DecisionSheetText
})
export type DecisionsScreenSelection = typeof DecisionsScreenSelection.Type

/**
 * The decisions screen operations reported to the parent: a changed filter,
 * a decision whose detail is requested, a close request for the details
 * sheet, the sheet settling, and a request to open the review of the selected
 * decision. The parent searches the rows, owns `busy`, `rows` and the
 * selection, and performs the navigation.
 */
export const DecisionsScreenEvents = UiSchema.TaggedEnum({
  ChangedFilter: { filter: DecisionsFilter },
  RequestedDecision: { decisionId: Schema.String },
  RequestedCloseDecision: { reason: DialogDismissReason },
  SettledDecision: { open: Schema.Boolean },
  RequestedOpenReview: {
    reviewId: Schema.String,
    decisionId: Schema.String
  }
})
export type DecisionsScreenEvents = typeof DecisionsScreenEvents.Type

/**
 * The starting filter a parent can use when it owns the decisions filter:
 * empty query, all issues and all outcomes.
 */
export const initialDecisionsFilter: DecisionsFilter = {
  query: "",
  issue: allDecisions,
  outcome: allDecisions
}

const ResolvedDecisionSelection = Schema.Struct({
  open: Schema.Boolean,
  detail: DecisionDetail,
  text: DecisionSheetText,
  screenshotAlt: Schema.String,
  svg: Schema.optional(ArchivedThumbnailSvg)
})
type ResolvedDecisionSelection = typeof ResolvedDecisionSelection.Type

const DecisionsScreenShellProps = Schema.Struct({
  filter: DecisionsFilter,
  busy: Schema.Boolean,
  rows: Schema.optional(Schema.Array(DecisionsTableRow)),
  issues: Schema.Array(DecisionsIssueOption),
  labels: DecisionsScreenLabels,
  select: Schema.optional(DecisionsToolbarSelect),
  selection: Schema.optional(ResolvedDecisionSelection)
})
type DecisionsScreenShellProps = typeof DecisionsScreenShellProps.Type

const DecisionsScreenMessage = UiSchema.TaggedEnum({
  ChangedQuery: { query: Schema.String },
  ChangedIssue: { issue: Schema.String },
  ChangedOutcome: { outcome: DecisionsOutcome },
  OpenedDecision: { decisionId: Schema.String },
  RequestedCloseDecision: { reason: DialogDismissReason },
  SettledDecision: { open: Schema.Boolean },
  RequestedOpenReview: {
    reviewId: Schema.String,
    decisionId: Schema.String
  }
})

const DecisionsScreenShell = Html.component({
  name: "DecisionsScreen",
  props: DecisionsScreenShellProps,
  model: Schema.Null,
  message: DecisionsScreenMessage,
  events: DecisionsScreenEvents,
  restore: false
}).make({
  init: () => null,
  update: {
    ChangedQuery: ($, { query }) =>
      $.emit(
        DecisionsScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, query }
        })
      ),
    ChangedIssue: ($, { issue }) =>
      $.emit(
        DecisionsScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, issue }
        })
      ),
    ChangedOutcome: ($, { outcome }) =>
      $.emit(
        DecisionsScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, outcome }
        })
      ),
    OpenedDecision: ($, { decisionId }) =>
      $.emit(DecisionsScreenEvents.RequestedDecision({ decisionId })),
    RequestedCloseDecision: ($, { reason }) =>
      $.emit(DecisionsScreenEvents.RequestedCloseDecision({ reason })),
    SettledDecision: ($, { open }) =>
      $.emit(DecisionsScreenEvents.SettledDecision({ open })),
    RequestedOpenReview: ($, { reviewId, decisionId }) =>
      $.emit(
        DecisionsScreenEvents.RequestedOpenReview({
          reviewId,
          decisionId
        })
      )
  },
  view: (h) => {
    const props = h.props
    const labels = props.labels
    const selection = props.selection
    return h.section
      .class(CLASSES.root)
      .attr("aria-label", labels.screen)
      .children(
        DecisionsToolbar(h, {
          props: {
            filter: props.filter,
            issues: props.issues,
            labels: labels.toolbar,
            ...(props.select === undefined
              ? {}
              : { select: props.select })
          },
          onEmit: {
            ChangedQuery: ({ query }) =>
              DecisionsScreenMessage.ChangedQuery({ query }),
            ChangedIssue: ({ issue }) =>
              DecisionsScreenMessage.ChangedIssue({ issue }),
            ChangedOutcome: ({ outcome }) =>
              DecisionsScreenMessage.ChangedOutcome({ outcome })
          }
        }),
        h.div
          .attr("aria-busy", props.busy ? "true" : "false")
          .children(
            props.rows === undefined
              ? undefined
              : DecisionsTable(h, {
                  props: {
                    rows: props.rows,
                    labels: labels.table
                  },
                  onEmit: {
                    DecisionOpened: ({ decisionId }) =>
                      DecisionsScreenMessage.OpenedDecision({ decisionId })
                  }
                })
          ),
        selection === undefined
          ? undefined
          : DecisionSheet(h, {
              props: {
                open: selection.open,
                detail: selection.detail,
                text: selection.text,
                labels: labels.sheet,
                screenshotAlt: selection.screenshotAlt,
                ...(selection.svg === undefined
                  ? {}
                  : { svg: selection.svg })
              },
              onEmit: {
                RequestedClose: ({ reason }) =>
                  DecisionsScreenMessage.RequestedCloseDecision({
                    reason
                  }),
                Settled: ({ open }) =>
                  DecisionsScreenMessage.SettledDecision({ open }),
                RequestedOpenReview: ({ reviewId, decisionId }) =>
                  DecisionsScreenMessage.RequestedOpenReview({
                    reviewId,
                    decisionId
                  })
              }
            })
      )
  }
})

/**
 * The options of the decisions screen. The parent supplies the dashboard
 * state it owns: the current `filter`, `busy` and the optional filtered
 * `rows` from its search, the issue filter options, the optional selected
 * decision with its detail and prepared text, every labeled translation, and
 * the optional popup and select configuration. `formatScreenshot(width)`
 * builds the localized screenshot label for the thumbnail shot of the
 * selected detail, and `resolveSvg(shot)` supplies the prepared object URL of
 * an archived SVG shot. `onEmit` receives the typed screen events. The screen
 * holds no filter of its own: it renders the supplied filter, reports every
 * toolbar change as a merged filter on `ChangedFilter`, and starts no request
 * itself.
 */
export interface DecisionsScreenOptions<Msg> {
  readonly filter: DecisionsFilter
  readonly busy: boolean
  readonly rows?: ReadonlyArray<DecisionsTableRow> | undefined
  readonly issues: ReadonlyArray<DecisionsIssueOption>
  readonly selection?: DecisionsScreenSelection | undefined
  readonly labels: DecisionsScreenLabels
  readonly select?: DecisionsToolbarSelect | undefined
  readonly formatScreenshot: (width: number) => string
  readonly resolveSvg?:
    | ((shot: Shot) => ArchivedThumbnailSvg | undefined)
    | undefined
  readonly onEmit?:
    | View.Child.Options<
        DecisionsScreenShellProps,
        DecisionsScreenEvents,
        NoInfer<Msg>
      >["onEmit"]
    | undefined
}

/**
 * The decision log screen: the shared decisions toolbar, the busy wrapper
 * that holds the decision table only once the parent has rows, and the
 * decision details sheet when the parent has a selection. It replaces the
 * React decisions screen over the shared toolbar, table and sheet packages.
 * The parent owns the filter, the rows and the selection; the screen renders
 * them and reports every filter, selection, close and open-review request to
 * its parent.
 */
export const DecisionsScreen = <Msg>(
  h: Html.H<Msg>,
  options: DecisionsScreenOptions<Msg>
) => {
  const selection = options.selection
  let resolvedSelection: ResolvedDecisionSelection | undefined
  if (selection !== undefined) {
    const shot = decisionThumbnail(selection.detail.round)
    const screenshotAlt = shot === undefined
      ? ""
      : options.formatScreenshot(shot.width)
    const svg = shot === undefined
      ? undefined
      : options.resolveSvg?.(shot)
    resolvedSelection = {
      open: selection.open,
      detail: selection.detail,
      text: selection.text,
      screenshotAlt,
      ...(svg === undefined ? {} : { svg })
    }
  }
  const props: DecisionsScreenShellProps = {
    filter: options.filter,
    busy: options.busy,
    ...(options.rows === undefined ? {} : { rows: options.rows }),
    issues: options.issues,
    labels: options.labels,
    ...(options.select === undefined ? {} : { select: options.select }),
    ...(resolvedSelection === undefined
      ? {}
      : { selection: resolvedSelection })
  }
  return DecisionsScreenShell(h, {
    props,
    ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit })
  })
}
