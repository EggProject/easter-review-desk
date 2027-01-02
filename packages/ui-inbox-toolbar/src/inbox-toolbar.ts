import { Schema } from "effect"
import { Command as EffectCommand, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import { DropdownMenu } from "@easter-review-desk/ui-dropdown-menu/dropdown-menu"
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
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"

const SEARCH_PATH = "m21 21-4.34-4.34"
const SCOPE_KEY = "scope"
const GROUPING_KEY = "groupBy"
const KINDS_KEY = "kinds"
const ORDER_KEY = "order"
const CLEAR_VARIANT = "ghost"
const CLEAR_SIZE = "icon-xs"

const CLASSES = {
  root: "review-desk-inbox-toolbar",
  searchField: "review-desk-inbox-toolbar-search-field",
  searchIcon: "review-desk-inbox-toolbar-search-icon",
  srOnly: "review-desk-inbox-toolbar-sr-only",
  toggles: "review-desk-inbox-toolbar-toggles",
  row: "review-desk-inbox-toolbar-row",
  kinds: "review-desk-inbox-toolbar-kinds",
  chips: "review-desk-inbox-toolbar-chips",
  chip: "review-desk-inbox-toolbar-chip",
  chipClear: "review-desk-inbox-toolbar-chip-clear",
  chipIcon: "review-desk-inbox-toolbar-chip-icon"
} as const

const REVIEW_KINDS = [
  "before-after",
  "spec-vs-result",
  "reference-vs-ours",
  "single",
  "variants",
  "text",
  "video",
  "batch",
  "html"
] as const

const SCOPES = ["waiting-user", "waiting-agent", "all"] as const
const GROUPINGS = ["issue", "session", "kind", "none"] as const
const ORDERS = ["oldest", "newest"] as const

const SEARCH_REFERENCE = "InboxToolbarSearch"
const SEARCH_INPUT_TYPE = "search"

const ICON_ATTRIBUTES = {
  xmlns: "http://www.w3.org/2000/svg",
  width: String(24),
  height: String(24),
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const

const SEARCH_ICON_CLASS = "lucide lucide-search " + CLASSES.searchIcon
const CLOSE_ICON_ATTRIBUTES = {
  ...ICON_ATTRIBUTES,
  "data-icon": "inline-end"
} as const
const CLOSE_ICON_CLASS = "lucide lucide-x " + CLASSES.chipIcon

const searchIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg.class(SEARCH_ICON_CLASS).attrs(ICON_ATTRIBUTES).children(
    h.path.attr("d", SEARCH_PATH),
    h.circle.attrs({ cx: String(11), cy: String(11), r: String(8) })
  )

const closeIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg.class(CLOSE_ICON_CLASS).attrs(CLOSE_ICON_ATTRIBUTES).children(
    h.path.attr("d", "M18 6 6 18"),
    h.path.attr("d", "m6 6 12 12")
  )

/**
 * The review kinds the toolbar filters by, in the original menu order.
 */
export const InboxFilterKind = Schema.Literals(REVIEW_KINDS)
export type InboxFilterKind = typeof InboxFilterKind.Type

/**
 * Which reviews wait for whom: the reviewer, the agent or everyone.
 */
export const InboxFilterScope = Schema.Literals(SCOPES)
export type InboxFilterScope = typeof InboxFilterScope.Type

/**
 * How the inbox groups its reviews.
 */
export const InboxFilterGroupBy = Schema.Literals(GROUPINGS)
export type InboxFilterGroupBy = typeof InboxFilterGroupBy.Type

/**
 * The order of the reviews in the inbox.
 */
export const InboxFilterOrder = Schema.Literals(ORDERS)
export type InboxFilterOrder = typeof InboxFilterOrder.Type

/**
 * The inbox filter model shared with the review state filter rules. The
 * caller owns it and applies every reported change. `issueKey` and
 * `sessionId` are absent while no issue or session filter is active.
 */
export const InboxFilter = Schema.Struct({
  query: Schema.String,
  kinds: Schema.Array(InboxFilterKind),
  issueKey: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String),
  scope: InboxFilterScope,
  groupBy: InboxFilterGroupBy,
  order: InboxFilterOrder
})
export type InboxFilter = typeof InboxFilter.Type

/**
 * The localized kind labels of the kind menu, one nonempty text per review
 * kind.
 */
export const InboxToolbarKindLabels = Schema.Struct({
  "before-after": Schema.NonEmptyString,
  "spec-vs-result": Schema.NonEmptyString,
  "reference-vs-ours": Schema.NonEmptyString,
  single: Schema.NonEmptyString,
  variants: Schema.NonEmptyString,
  text: Schema.NonEmptyString,
  video: Schema.NonEmptyString,
  batch: Schema.NonEmptyString,
  html: Schema.NonEmptyString
})
export type InboxToolbarKindLabels = typeof InboxToolbarKindLabels.Type

/**
 * The localized waiting-state toggle labels: waiting for the reviewer,
 * waiting for the agent, and everyone.
 */
export const InboxToolbarStatusLabels = Schema.Struct({
  user: Schema.NonEmptyString,
  agent: Schema.NonEmptyString
})
export type InboxToolbarStatusLabels = typeof InboxToolbarStatusLabels.Type

/**
 * Every localized text and accessible name the caller supplies to the
 * toolbar. The package carries no translations.
 */
export const InboxToolbarLabels = Schema.Struct({
  search: Schema.NonEmptyString,
  placeholder: Schema.NonEmptyString,
  waitingFor: Schema.NonEmptyString,
  status: InboxToolbarStatusLabels,
  all: Schema.NonEmptyString,
  group: Schema.NonEmptyString,
  issue: Schema.NonEmptyString,
  session: Schema.NonEmptyString,
  kind: Schema.NonEmptyString,
  none: Schema.NonEmptyString,
  sort: Schema.NonEmptyString,
  oldest: Schema.NonEmptyString,
  newest: Schema.NonEmptyString,
  clearIssue: Schema.NonEmptyString,
  clearSession: Schema.NonEmptyString,
  kinds: InboxToolbarKindLabels
})
export type InboxToolbarLabels = typeof InboxToolbarLabels.Type

/**
 * The optional positioning offsets of the kind menu from the caller's
 * configuration, matching the shared dropdown menu.
 */
export const InboxToolbarPopup = Schema.Struct({
  sideOffset: Schema.optional(Schema.Number),
  alignOffset: Schema.optional(Schema.Number)
})
export type InboxToolbarPopup = typeof InboxToolbarPopup.Type

export const InboxToolbarProps = Schema.Struct({
  filter: InboxFilter,
  labels: InboxToolbarLabels,
  popup: Schema.optional(InboxToolbarPopup),
  searchFocusRequest: Schema.optional(Schema.Int)
})
export type InboxToolbarProps = typeof InboxToolbarProps.Type

/**
 * The filter changes the toolbar asks the parent to apply. The parent stores
 * the new filter and passes it back as `props.filter`; the toolbar starts no
 * request itself.
 */
export const InboxToolbarEvents = UiSchema.TaggedEnum({
  ChangedQuery: { query: Schema.String },
  ChangedKinds: { kinds: Schema.Array(InboxFilterKind) },
  ChangedScope: { scope: InboxFilterScope },
  ChangedGroupBy: { groupBy: InboxFilterGroupBy },
  ChangedOrder: { order: InboxFilterOrder },
  ClearedIssueFilter: {},
  ClearedSessionFilter: {}
})
export type InboxToolbarEvents = typeof InboxToolbarEvents.Type

const InboxToolbarMessage = UiSchema.TaggedEnum({
  ChangedQuery: { query: Schema.String },
  ChangedKinds: { kinds: Schema.Array(InboxFilterKind) },
  ChangedScope: { scope: InboxFilterScope },
  ChangedGroupBy: { groupBy: InboxFilterGroupBy },
  ChangedOrder: { order: InboxFilterOrder },
  PickedKind: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
  ClearedIssueFilter: {},
  ClearedSessionFilter: {},
  RequestedOpenKinds: {},
  RequestedCloseKinds: {},
  FocusSearchRequested: {}
})

const InboxToolbarModel = Schema.Struct({
  kindsOpen: Schema.Boolean
})

const SearchInput = Html.ref(SEARCH_REFERENCE, "input")

const focusSearch = HtmlCommand.Focus.make({ ref: SearchInput }).pipe(
  EffectCommand.asNoop
)

const parseScope = (value: string | undefined): InboxFilterScope | undefined =>
  value === "waiting-user" || value === "waiting-agent" || value === "all"
    ? value
    : undefined

const parseGroupBy = (
  value: string | undefined
): InboxFilterGroupBy | undefined =>
  value === "issue" || value === "session" || value === "kind" ||
      value === "none"
    ? value
    : undefined

const parseOrder = (value: string | undefined): InboxFilterOrder | undefined =>
  value === "oldest" || value === "newest" ? value : undefined

/**
 * The filter toolbar of the inbox: the search field, the waiting-state,
 * grouping and sort toggles, the kind menu and the removable issue and
 * session filter chips. The caller owns the `InboxFilter` and applies every
 * reported event; the toolbar holds only whether the kind menu is open. A
 * change of `searchFocusRequest` focuses the search field, so the parent can
 * return focus after resetting the filter. The component starts no network
 * request.
 */
export const InboxToolbar = Html.component({
  name: "InboxToolbar",
  props: InboxToolbarProps,
  model: InboxToolbarModel,
  message: InboxToolbarMessage,
  events: InboxToolbarEvents,
  restore: false
}).make({
  init: () => ({ kindsOpen: false }),
  onPropsChange: (props, previous) =>
    props.searchFocusRequest !== undefined &&
        props.searchFocusRequest !== previous.searchFocusRequest
      ? InboxToolbarMessage.FocusSearchRequested()
      : undefined,
  update: {
    ChangedQuery: ($, { query }) =>
      $.emit(InboxToolbarEvents.ChangedQuery({ query })),
    ChangedKinds: ($, { kinds }) =>
      $.emit(InboxToolbarEvents.ChangedKinds({ kinds })),
    ChangedScope: ($, { scope }) =>
      $.emit(InboxToolbarEvents.ChangedScope({ scope })),
    ChangedGroupBy: ($, { groupBy }) =>
      $.emit(InboxToolbarEvents.ChangedGroupBy({ groupBy })),
    ChangedOrder: ($, { order }) =>
      $.emit(InboxToolbarEvents.ChangedOrder({ order })),
    PickedKind: ($, { value, checked }) => {
      const kind = REVIEW_KINDS.find((entry) => entry === value)
      if (kind === undefined) return $.model
      const current = $.props.filter.kinds
      const selected = checked ?? !current.includes(kind)
      const kinds = selected
        ? current.includes(kind) ? current : [...current, kind]
        : current.filter((entry) => entry !== kind)
      return $.emit(InboxToolbarEvents.ChangedKinds({ kinds }))
    },
    ClearedIssueFilter: ($) =>
      $.set($.model)
        .emit(InboxToolbarEvents.ClearedIssueFilter())
        .run(focusSearch),
    ClearedSessionFilter: ($) =>
      $.set($.model)
        .emit(InboxToolbarEvents.ClearedSessionFilter())
        .run(focusSearch),
    RequestedOpenKinds: ($) => $.evolve({ kindsOpen: true }),
    RequestedCloseKinds: ($) => $.evolve({ kindsOpen: false }),
    FocusSearchRequested: ($) => $.run(focusSearch)
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const scopeLabels = {
      "waiting-user": labels.status.user,
      "waiting-agent": labels.status.agent,
      all: labels.all
    }
    const filter = props.filter
    const popup = props.popup
    const issueKey = filter.issueKey === undefined || filter.issueKey === ""
      ? undefined
      : filter.issueKey
    const sessionId = filter.sessionId === undefined || filter.sessionId === ""
      ? undefined
      : filter.sessionId
    const searchId = h.id("inbox-query")
    const kindItems = REVIEW_KINDS.map((kind) => ({
      value: kind,
      label: labels.kinds[kind],
      checked: filter.kinds.includes(kind)
    }))

    return h.div.class(CLASSES.root).children(
      FieldGroup(h).children(
        Field(h).class(CLASSES.searchField).children(
          FieldLabel(h, { htmlFor: searchId })
            .class(CLASSES.srOnly)
            .children(labels.search),
          InputGroup(h).children(
            InputGroupAddon(h).children(searchIcon(h)),
            InputGroupInput(h, {
              props: { value: filter.query },
              onUpdate: ({ value }) =>
                InboxToolbarMessage.ChangedQuery({ query: value })
            })
              .ref(SearchInput)
              .attr("id", searchId)
              .attr("type", SEARCH_INPUT_TYPE)
              .attr("placeholder", labels.placeholder)
          )
        )
      ),
      h.div.class(CLASSES.toggles).children(
        ToggleGroup(h, {
          key: SCOPE_KEY,
          props: {
            value: [filter.scope],
            items: SCOPES.map((value) => ({ value }))
          },
          onEmit: {
            Toggled: ({ value }) => {
              const scope = parseScope(value[0])
              return scope === undefined
                ? undefined
                : InboxToolbarMessage.ChangedScope({ scope })
            }
          },
          variant: "outline",
          size: "sm",
          spacing: 0,
          view: (group) =>
            group
              .root(h.div.attr("aria-label", labels.waitingFor))
              .children(
                SCOPES.map(value =>
                  group
                    .item({ element: h.button.attr("aria-label", scopeLabels[value]), value })
                    .children(scopeLabels[value])
                )
              )
        }),
        ToggleGroup(h, {
          key: GROUPING_KEY,
          props: {
            value: [filter.groupBy],
            items: GROUPINGS.map((value) => ({ value }))
          },
          onEmit: {
            Toggled: ({ value }) => {
              const groupBy = parseGroupBy(value[0])
              return groupBy === undefined
                ? undefined
                : InboxToolbarMessage.ChangedGroupBy({ groupBy })
            }
          },
          variant: "outline",
          size: "sm",
          spacing: 0,
          view: (group) =>
            group
              .root(h.div.attr("aria-label", labels.group))
              .children(
                GROUPINGS.map(value =>
                  group
                    .item({ element: h.button.attr("aria-label", labels[value]), value })
                    .children(labels[value])
                )
              )
        })
      ),
      h.div.class(CLASSES.row).children(
        DropdownMenu(h, {
          key: KINDS_KEY,
          props: {
            open: model.kindsOpen,
            items: kindItems,
            ...(popup?.sideOffset === undefined
              ? {}
              : { sideOffset: popup.sideOffset }),
            ...(popup?.alignOffset === undefined
              ? {}
              : { alignOffset: popup.alignOffset })
          },
          onEmit: (event) => {
            switch (event._tag) {
              case "RequestedOpen":
                return InboxToolbarMessage.RequestedOpenKinds()
              case "RequestedClose":
                return InboxToolbarMessage.RequestedCloseKinds()
              case "Picked":
                return InboxToolbarMessage.PickedKind({
                  value: event.value,
                  ...(event.checked === undefined
                    ? {}
                    : { checked: event.checked })
                })
              default:
                return undefined
            }
          },
          view: (menu) =>
            h.div.class(CLASSES.kinds).children(
              menu
                .trigger({ element: Button(h, { variant: "outline" }) })
                .children(labels.kind),
              menu.portal(h.div).children(
                menu.content(h.div).children(
                  menu.group({ element: h.div, group: KINDS_KEY }).children(
                    REVIEW_KINDS.map((kind) =>
                      menu
                        .checkboxItem({ element: h.div, value: kind })
                        .children(labels.kinds[kind])
                    )
                  )
                )
              )
            )
        }),
        ToggleGroup(h, {
          key: ORDER_KEY,
          props: {
            value: [filter.order],
            items: ORDERS.map((value) => ({ value }))
          },
          onEmit: {
            Toggled: ({ value }) => {
              const order = parseOrder(value[0])
              return order === undefined
                ? undefined
                : InboxToolbarMessage.ChangedOrder({ order })
            }
          },
          variant: "outline",
          view: (group) =>
            group.root(h.div.attr("aria-label", labels.sort)).children(
              ORDERS.map(value =>
                group
                  .item({ element: h.button.attr("aria-label", labels[value]), value })
                  .children(labels[value])
              )
            )
        })
      ),
      issueKey === undefined && sessionId === undefined
        ? undefined
        : h.div.class(CLASSES.chips).children(
            issueKey === undefined
              ? undefined
              : Badge(h, "outline").class(CLASSES.chip).children(
                issueKey,
                Button(h, {
                  props: { type: "button" },
                  onPress: InboxToolbarMessage.ClearedIssueFilter()
                })
                  .class(CLASSES.chipClear)
                  .attr("data-variant", CLEAR_VARIANT)
                  .attr("data-size", CLEAR_SIZE)
                  .attr("aria-label", labels.clearIssue)
                  .children(closeIcon(h))
              ),
            sessionId === undefined
              ? undefined
              : Badge(h, "outline").class(CLASSES.chip).children(
                sessionId,
                Button(h, {
                  props: { type: "button" },
                  onPress: InboxToolbarMessage.ClearedSessionFilter()
                })
                  .class(CLASSES.chipClear)
                  .attr("data-variant", CLEAR_VARIANT)
                  .attr("data-size", CLEAR_SIZE)
                  .attr("aria-label", labels.clearSession)
                  .children(closeIcon(h))
              )
          )
    )
  }
})
