import { Schema } from "effect"
import { Command as EffectCommand, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Empty,
  EmptyHeader,
  EmptyTitle
} from "@easter-review-desk/ui-empty/empty"
import {
  ReviewOutcomeLabels,
  outcomeLabel
} from "@easter-review-desk/ui-review-decision/review-decision"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow
} from "@easter-review-desk/ui-table/table"

const COLUMNS = ["identifier", "decision", "item", "issue", "session", "when", "note"] as const
const OPENER_REFERENCE = "DecisionsTableRowOpener"
const DETAILS_VARIANT = "link"
const DETAILS_SIZE = "sm"

const CLASSES = {
  root: "review-desk-decisions-table",
  width: "review-desk-decisions-table-width",
  row: "review-desk-decisions-table-row",
  details: "review-desk-decisions-table-details",
  code: "review-desk-decisions-table-code",
  decision: "review-desk-decisions-table-decision",
  note: "review-desk-decisions-table-note"
} as const

const RowOpener = Html.ref(OPENER_REFERENCE, "button")

/**
 * The localized column names, empty message and outcome labels the caller
 * supplies. The package carries no translations.
 */
export const DecisionsTableLabels = Schema.Struct({
  identifier: Schema.NonEmptyString,
  decision: Schema.NonEmptyString,
  item: Schema.NonEmptyString,
  issue: Schema.NonEmptyString,
  session: Schema.NonEmptyString,
  when: Schema.NonEmptyString,
  note: Schema.NonEmptyString,
  empty: Schema.NonEmptyString,
  outcomes: ReviewOutcomeLabels
})
export type DecisionsTableLabels = typeof DecisionsTableLabels.Type

/**
 * One prepared decision row. The caller supplies the already localized
 * decision choice line, the waiting text computed from a fixed current time,
 * the first-line note preview and the accessible details button label.
 */
export const DecisionsTableRow = Schema.Struct({
  decision: Decision,
  label: Schema.String,
  waiting: Schema.String,
  note: Schema.String,
  detailsLabel: Schema.NonEmptyString
})
export type DecisionsTableRow = typeof DecisionsTableRow.Type

export const DecisionsTableProps = Schema.Struct({
  rows: Schema.Array(DecisionsTableRow),
  labels: DecisionsTableLabels
})
export type DecisionsTableProps = typeof DecisionsTableProps.Type

/**
 * The row selection the table reports: the id of the decision whose row was
 * activated. The parent loads the detail and opens the sheet.
 */
export const DecisionsTableEvents = UiSchema.TaggedEnum({
  DecisionOpened: { decisionId: Schema.String }
})
export type DecisionsTableEvents = typeof DecisionsTableEvents.Type

const DecisionsTableMessage = UiSchema.TaggedEnum({
  ClickedRow: { decisionId: Schema.String },
  FocusedOpener: { decisionId: Schema.String }
})

/**
 * The decision log table: a scrollable table with the identifier, outcome and
 * choice, review title, issue, session, waiting time and first-line note
 * preview of every row, or the empty state when there are no rows. Clicking a
 * row focuses the row's details button and reports `DecisionOpened`, so the
 * details sheet can return focus to that button when it closes. The table
 * carries no copy, starts no request and keeps no selection state.
 */
export const DecisionsTable = Html.component({
  name: "DecisionsTable",
  props: DecisionsTableProps,
  model: Schema.Null,
  message: DecisionsTableMessage,
  events: DecisionsTableEvents
}).make({
  init: () => null,
  update: {
    ClickedRow: ($, { decisionId }) =>
      $.run(
        HtmlCommand.Focus.make({
          ref: RowOpener.at(decisionId)
        }).pipe(
          EffectCommand.as(
            DecisionsTableMessage.FocusedOpener({ decisionId })
          )
        )
      ),
    FocusedOpener: ($, { decisionId }) =>
      $.emit(DecisionsTableEvents.DecisionOpened({ decisionId }))
  },
  view: (h) => {
    const { rows, labels } = h.props
    if (rows.length === 0) {
      return Empty(h).children(
        EmptyHeader(h).children(
          EmptyTitle(h).children(labels.empty)
        )
      )
    }

    return ScrollArea(h, {
      class: CLASSES.root,
      orientation: "horizontal",
      children: [h.div.class(CLASSES.width).children(
        TableContainer(h).children(
          Table(h).children(
            TableHeader(h).children(
              TableRow(h).children(
                COLUMNS.map((column) =>
                  TableHead(h).key(column).children(labels[column])
                )
              )
            ),
            TableBody(h).children(
              rows.map((row) => {
                const decision = row.decision
                return TableRow(h)
                  .key(decision.id)
                  .class(CLASSES.row)
                  .on(
                    "click",
                    DecisionsTableMessage.ClickedRow({
                      decisionId: decision.id
                    })
                  )
                  .children(
                    TableCell(h).children(
                      Button(h)
                        .class(CLASSES.details)
                        .attr("data-slot", "button")
                        .attr("data-variant", DETAILS_VARIANT)
                        .attr("data-size", DETAILS_SIZE)
                        .attr("aria-label", row.detailsLabel)
                        .ref(RowOpener.at(decision.id))
                        .children(
                          h.code.class(CLASSES.code).children(decision.id)
                        )
                    ),
                    TableCell(h).children(
                      h.div.class(CLASSES.decision).children(
                        Badge(h, "secondary").children(
                          outcomeLabel(decision.outcome, labels.outcomes)
                        ),
                        row.label
                      )
                    ),
                    TableCell(h).children(decision.reviewTitle),
                    TableCell(h).children(decision.issueKey),
                    TableCell(h).children(decision.sessionId),
                    TableCell(h).children(row.waiting),
                    TableCell(h).children(
                      h.div.class(CLASSES.note).children(row.note)
                    )
                  )
              })
            )
          )
        )
      )]
    })
  }
})
