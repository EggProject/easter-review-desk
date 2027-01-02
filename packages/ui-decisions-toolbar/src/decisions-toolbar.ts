import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Outcome } from "@easter-review-desk/domain-schemas/review"
import {
  Field,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput
} from "@easter-review-desk/ui-input-group/input-group"
import { Select } from "@easter-review-desk/ui-select/select"
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"

const SEARCH_ICON_CLASS = "lucide lucide-search"
const SVG_NAMESPACE = "http://www.w3.org/2000/svg"
const SEARCH_PATH = "m21 21-4.34-4.34"
const SEARCH_INPUT_TYPE = "search"
const ISSUES_GROUP = "issues"

const CLASSES = {
  root: "review-desk-decisions-toolbar",
  search: "review-desk-decisions-toolbar-search",
  srOnly: "review-desk-decisions-toolbar-sr-only",
  issue: "review-desk-decisions-toolbar-issue",
  issueTrigger: "review-desk-decisions-toolbar-issue-trigger",
  outcomes: "review-desk-decisions-toolbar-outcomes"
} as const

const QUERY_ID = "decisions-query"
const ROUND_STROKE = "round" as const

/**
 * The outcome filter values: every decision, or one of the three domain
 * outcomes.
 */
export const DecisionsOutcome = Schema.Union([
  Schema.Literal("all"),
  Outcome
])
export type DecisionsOutcome = typeof DecisionsOutcome.Type

export const DecisionsFilter = Schema.Struct({
  query: Schema.String,
  issue: Schema.String,
  outcome: DecisionsOutcome
})
export type DecisionsFilter = typeof DecisionsFilter.Type

export const allDecisions = "all" satisfies DecisionsFilter["outcome"]

export const DecisionsIssueOption = Schema.Struct({
  value: Schema.String,
  label: Schema.String
})
export type DecisionsIssueOption = typeof DecisionsIssueOption.Type

/**
 * The localized labels the caller supplies to the toolbar. The package
 * carries no translations.
 */
export const DecisionsToolbarLabels = Schema.Struct({
  search: Schema.NonEmptyString,
  issue: Schema.NonEmptyString,
  allIssues: Schema.NonEmptyString,
  outcome: Schema.NonEmptyString,
  all: Schema.NonEmptyString,
  accepted: Schema.NonEmptyString,
  changes: Schema.NonEmptyString,
  rejected: Schema.NonEmptyString
})
export type DecisionsToolbarLabels = typeof DecisionsToolbarLabels.Type

/**
 * Optional POPUP and select settings from the caller's configuration:
 * `sideOffset` and `alignOffset` in pixels and whether the popup aligns an
 * item with the trigger.
 */
export const DecisionsToolbarSelect = Schema.Struct({
  sideOffset: Schema.optional(Schema.Number),
  alignOffset: Schema.optional(Schema.Number),
  alignItemWithTrigger: Schema.optional(Schema.Boolean)
})
export type DecisionsToolbarSelect = typeof DecisionsToolbarSelect.Type

export const DecisionsToolbarProps = Schema.Struct({
  filter: DecisionsFilter,
  issues: Schema.Array(DecisionsIssueOption),
  labels: DecisionsToolbarLabels,
  select: Schema.optional(DecisionsToolbarSelect)
})
export type DecisionsToolbarProps = typeof DecisionsToolbarProps.Type

/**
 * The filter changes the toolbar reports: a changed search text, a chosen
 * issue (or the all-issues entry) and a chosen outcome. The toolbar keeps no
 * filter state itself for the parent's rows; it only owns whether its issue
 * select popup is open.
 */
export const DecisionsToolbarEvents = UiSchema.TaggedEnum({
  ChangedQuery: { query: Schema.String },
  ChangedIssue: { issue: Schema.String },
  ChangedOutcome: { outcome: DecisionsOutcome }
})
export type DecisionsToolbarEvents = typeof DecisionsToolbarEvents.Type

const DecisionsToolbarMessage = UiSchema.TaggedEnum({
  RequestedOpenIssue: {},
  RequestedCloseIssue: {},
  PickedIssue: { value: Schema.String },
  ChangedQuery: { query: Schema.String },
  ToggledOutcome: { value: Schema.Array(Schema.String) }
})

const OUTCOME_VALUES: ReadonlyArray<DecisionsOutcome> = [
  allDecisions,
  "accepted",
  "accepted-with-changes",
  "rejected"
]

const SearchIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .class(SEARCH_ICON_CLASS)
    .attrs({
      xmlns: SVG_NAMESPACE,
      width: String(24),
      height: String(24),
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "stroke-linecap": ROUND_STROKE,
      "stroke-linejoin": ROUND_STROKE,
      "aria-hidden": "true"
    })
    .children(
      h.path.attr("d", SEARCH_PATH),
      h.circle.attrs({ cx: String(11), cy: String(11), r: String(8) })
    )

/**
 * The filter toolbar of the decision log: the search field with its hidden
 * label and search icon, the issue select with the all-issues entry, and the
 * outline toggle group of the four outcome choices. The caller supplies the
 * current filter, the issue options and every label; the toolbar reports
 * filter changes as typed events and keeps no server state. Pressing the
 * already selected outcome is ignored, as in the original toolbar.
 */
export const DecisionsToolbar = Html.component({
  name: "DecisionsToolbar",
  props: DecisionsToolbarProps,
  model: Schema.Struct({ issueOpen: Schema.Boolean }),
  message: DecisionsToolbarMessage,
  events: DecisionsToolbarEvents,
  restore: false
}).make({
  init: () => ({ issueOpen: false }),
  update: {
    RequestedOpenIssue: ($) => $.evolve({ issueOpen: true }),
    RequestedCloseIssue: ($) =>
      $.model.issueOpen ? $.evolve({ issueOpen: false }) : $.model,
    PickedIssue: ($, { value }) =>
      value === $.props.filter.issue
        ? $.evolve({ issueOpen: false })
        : $.evolve({ issueOpen: false }).emit(
            DecisionsToolbarEvents.ChangedIssue({ issue: value })
          ),
    ChangedQuery: ($, { query }) =>
      $.emit(DecisionsToolbarEvents.ChangedQuery({ query })),
    ToggledOutcome: ($, { value }) => {
      const selected = value[0]
      const outcome = selected === undefined
        ? undefined
        : OUTCOME_VALUES.find((entry) => entry === selected)
      return outcome === undefined
        ? $.model
        : $.emit(DecisionsToolbarEvents.ChangedOutcome({ outcome }))
    }
  },
  view: (h, model) => {
    const { filter, issues, labels, select } = h.props
    const items = [
      { value: allDecisions, label: labels.allIssues },
      ...issues
    ]
    const outcomes: ReadonlyArray<{
      readonly value: DecisionsOutcome
      readonly label: string
    }> = [
      { value: allDecisions, label: labels.all },
      { value: "accepted", label: labels.accepted },
      { value: "accepted-with-changes", label: labels.changes },
      { value: "rejected", label: labels.rejected }
    ]
    const selectProps = {
      open: model.issueOpen,
      value: filter.issue,
      items,
      ...(select === undefined
        ? {}
        : {
            ...(select.sideOffset === undefined
              ? {}
              : { sideOffset: select.sideOffset }),
            ...(select.alignOffset === undefined
              ? {}
              : { alignOffset: select.alignOffset }),
            ...(select.alignItemWithTrigger === undefined
              ? {}
              : { alignItemWithTrigger: select.alignItemWithTrigger })
          })
    }

    return h.div.class(CLASSES.root).children(
      FieldGroup(h).class(CLASSES.search).children(
        Field(h).children(
          FieldLabel(h, { htmlFor: QUERY_ID })
            .class(CLASSES.srOnly)
            .children(labels.search),
          InputGroup(h).children(
            InputGroupAddon(h).children(SearchIcon(h)),
            InputGroupInput(h, {
              props: { value: filter.query },
              onUpdate: ({ value }) =>
                DecisionsToolbarMessage.ChangedQuery({ query: value })
            })
              .attr("id", QUERY_ID)
              .attr("type", SEARCH_INPUT_TYPE)
              .attr("placeholder", labels.search)
          )
        )
      ),
      Select(h, {
        props: selectProps,
        onEmit: {
          RequestedOpen: () =>
            DecisionsToolbarMessage.RequestedOpenIssue(),
          RequestedClose: () =>
            DecisionsToolbarMessage.RequestedCloseIssue(),
          Picked: ({ value }) =>
            typeof value === "string"
              ? DecisionsToolbarMessage.PickedIssue({ value })
              : undefined,
          Settled: () => undefined
        },
        view: (selectView) =>
          h.div.class(CLASSES.issue).children(
            selectView
              .trigger({
                element: h.button
                  .class(CLASSES.issueTrigger)
                  .attr("aria-label", labels.issue)
              })
              .children(selectView.value(h.span)),
            selectView.portal(h.div).children(
              selectView.content(h.div).children(
                selectView.scrollUpButton({ element: h.div }),
                selectView.list(h.div).children(
                  selectView
                    .group({ element: h.div, group: ISSUES_GROUP })
                    .children(
                      items.map((item) =>
                        selectView
                          .item({ element: h.div, value: item.value })
                          .children(
                            selectView
                              .itemText(h.div)
                              .children(item.label),
                            selectView.itemIndicator({
                              element: h.span,
                              value: item.value
                            })
                          )
                      )
                    )
                ),
                selectView.scrollDownButton({ element: h.div })
              )
            )
          )
      }),
      ToggleGroup(h, {
        props: {
          value: [filter.outcome],
          items: outcomes.map(({ value }) => ({ value }))
        },
        onEmit: {
          Toggled: ({ value }) =>
            DecisionsToolbarMessage.ToggledOutcome({ value })
        },
        variant: "outline",
        size: "sm",
        view: (group) =>
          group
            .root(
              h.div
                .class(CLASSES.outcomes)
                .attr("aria-label", labels.outcome)
            )
            .children(
              outcomes.map(({ value, label }) =>
                group
                  .item({ element: h.button.attr("aria-label", label), value })
                  .children(label)
              )
            )
      })
    )
  }
})
