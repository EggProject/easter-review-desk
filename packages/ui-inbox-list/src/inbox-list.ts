import { Schema } from "effect"
import { Command as EffectCommand, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { config } from "@easter-review-desk/review-state/config"
import { reviewThumbs } from "@easter-review-desk/review-state/lib/review-view"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle
} from "@easter-review-desk/ui-empty/empty"
import {
  InboxBadges,
  InboxBadgesLabels
} from "@easter-review-desk/ui-inbox-badges/inbox-badges"
import {
  InboxFilter,
  InboxFilterGroupBy,
  InboxFilterKind,
  InboxFilterOrder,
  InboxFilterScope,
  InboxToolbar,
  InboxToolbarLabels,
  InboxToolbarPopup
} from "@easter-review-desk/ui-inbox-toolbar/inbox-toolbar"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from "@easter-review-desk/ui-item/item"
import { Kbd } from "@easter-review-desk/ui-kbd/kbd"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"

const IMAGE_PATH = "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"
const ROW_PREFIX = "inbox-row-"

const CLASSES = {
  root: "review-desk-inbox-list",
  scroll: "review-desk-inbox-list-scroll",
  group: "review-desk-inbox-list-group",
  heading: "review-desk-inbox-list-heading",
  row: "review-desk-inbox-list-row",
  content: "review-desk-inbox-list-content",
  description: "review-desk-inbox-list-description",
  thumb: "review-desk-inbox-list-thumb",
  footer: "review-desk-inbox-list-footer",
  srOnly: "review-desk-inbox-list-sr-only"
} as const

const ROW_REFERENCE = "InboxListRow"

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

const APP_WINDOW_ICON_CLASS = "lucide lucide-app-window"
const FILE_TEXT_ICON_CLASS = "lucide lucide-file-text"
const VIDEO_ICON_CLASS = "lucide lucide-video"
const IMAGE_ICON_CLASS = "lucide lucide-image"

/**
 * One review row of the inbox list: the domain review and the localized badge
 * labels the caller prepared for it.
 */
export const InboxListReview = Schema.Struct({
  review: Review,
  badges: InboxBadgesLabels
})
export type InboxListReview = typeof InboxListReview.Type

/**
 * One group of inbox rows: its key, its already localized heading label and
 * formatted review count, and its rows. An empty label hides the heading, as
 * the ungrouped list does.
 */
export const InboxListGroup = Schema.Struct({
  key: Schema.String,
  label: Schema.String,
  count: Schema.String,
  reviews: Schema.Array(InboxListReview)
})
export type InboxListGroup = typeof InboxListGroup.Type

/**
 * Every localized text and accessible name the caller supplies to the list:
 * the region name, the two empty-state titles, the clear-filters button, the
 * keyboard hint texts and the labels of the embedded toolbar. The package
 * carries no translations.
 */
export const InboxListLabels = Schema.Struct({
  inbox: Schema.NonEmptyString,
  empty: Schema.NonEmptyString,
  noMatch: Schema.NonEmptyString,
  clearFilters: Schema.NonEmptyString,
  next: Schema.NonEmptyString,
  previous: Schema.NonEmptyString,
  open: Schema.NonEmptyString,
  enter: Schema.NonEmptyString,
  toolbar: InboxToolbarLabels
})
export type InboxListLabels = typeof InboxListLabels.Type

/**
 * The props of the inbox list: the groups, the current filter owned by the
 * caller, the localized labels, the selected row, the optional toolbar popup
 * offsets and an optional counter whose change focuses and reveals the
 * selected row.
 */
export const InboxListProps = Schema.Struct({
  groups: Schema.Array(InboxListGroup),
  filter: InboxFilter,
  labels: InboxListLabels,
  selectedId: Schema.optional(Schema.String),
  popup: Schema.optional(InboxToolbarPopup),
  rowFocusRequest: Schema.optional(Schema.Int)
})
export type InboxListProps = typeof InboxListProps.Type

/**
 * Everything the list reports to its parent: every toolbar filter change, the
 * clear-filters press of the empty state, the focused, selected and opened
 * rows. The list holds no filter of its own and starts no request.
 */
export const InboxListEvents = UiSchema.TaggedEnum({
  ChangedQuery: { query: Schema.String },
  ChangedKinds: { kinds: Schema.Array(InboxFilterKind) },
  ChangedScope: { scope: InboxFilterScope },
  ChangedGroupBy: { groupBy: InboxFilterGroupBy },
  ChangedOrder: { order: InboxFilterOrder },
  ClearedIssueFilter: {},
  ClearedSessionFilter: {},
  RequestedClearFilters: {},
  FocusedRow: { reviewId: Schema.String },
  SelectedRow: { reviewId: Schema.String },
  RequestedOpenReview: { reviewId: Schema.String }
})
export type InboxListEvents = typeof InboxListEvents.Type

const InboxListMessage = UiSchema.TaggedEnum({
  ChangedQuery: { query: Schema.String },
  ChangedKinds: { kinds: Schema.Array(InboxFilterKind) },
  ChangedScope: { scope: InboxFilterScope },
  ChangedGroupBy: { groupBy: InboxFilterGroupBy },
  ChangedOrder: { order: InboxFilterOrder },
  ClearedIssueFilter: {},
  ClearedSessionFilter: {},
  PressedClearFilters: {},
  FocusedRow: { reviewId: Schema.String },
  SelectedRow: { reviewId: Schema.String },
  OpenedRow: { reviewId: Schema.String },
  FocusRowRequested: { reviewId: Schema.String }
})

const InboxListModel = Schema.Struct({
  searchFocusRequest: Schema.Int
})

const RowRef = Html.ref(ROW_REFERENCE, "div")

const focusRow = (reviewId: string) =>
  HtmlCommand.Focus.make({ ref: RowRef.at(reviewId) }).pipe(
    EffectCommand.asNoop
  )

const revealRow = (reviewId: string) =>
  HtmlCommand.ScrollIntoView.make({
    ref: RowRef.at(reviewId),
    options: { block: "nearest" }
  }).pipe(EffectCommand.asNoop)

const isStartingFilter = (filter: InboxFilter): boolean =>
  filter.scope === "waiting-user" &&
  filter.query === "" &&
  filter.kinds.length === 0 &&
  (filter.issueKey === undefined || filter.issueKey === "") &&
  (filter.sessionId === undefined || filter.sessionId === "")

const WINDOW_TAB_ONE_PATH = "M14 4v4"
const WINDOW_TAB_TWO_PATH = "M18 4v4"
const WINDOW_TOOLBAR_PATH = "M2 8h20"
const FILE_OUTLINE_PATH =
  "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"
const FILE_FOLD_PATH = "M14 2v5a1 1 0 0 0 1 1h5"
const FILE_FIRST_LINE_PATH = "M10 9H8"
const FILE_SECOND_LINE_PATH = "M16 13H8"
const FILE_THIRD_LINE_PATH = "M16 17H8"
const VIDEO_LENS_PATH =
  "m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"

const appWindowIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(APP_WINDOW_ICON_CLASS)
    .attrs(ICON_ATTRIBUTES)
    .children(
      h.rect.attrs({
        x: String(2),
        y: String(4),
        width: String(20),
        height: String(16),
        rx: String(2)
      }),
      h.path.attr("d", WINDOW_TAB_ONE_PATH),
      h.path.attr("d", WINDOW_TAB_TWO_PATH),
      h.path.attr("d", WINDOW_TOOLBAR_PATH)
    )

const fileTextIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(FILE_TEXT_ICON_CLASS)
    .attrs(ICON_ATTRIBUTES)
    .children(
      h.path.attr(
        "d",
        FILE_OUTLINE_PATH
      ),
      h.path.attr("d", FILE_FOLD_PATH),
      h.path.attr("d", FILE_FIRST_LINE_PATH),
      h.path.attr("d", FILE_SECOND_LINE_PATH),
      h.path.attr("d", FILE_THIRD_LINE_PATH)
    )

const videoIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(VIDEO_ICON_CLASS)
    .attrs(ICON_ATTRIBUTES)
    .children(
      h.path.attr(
        "d",
        VIDEO_LENS_PATH
      ),
      h.rect.attrs({
        x: String(2),
        y: String(6),
        width: String(14),
        height: String(12),
        rx: String(2)
      })
    )

const imageIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(IMAGE_ICON_CLASS)
    .attrs(ICON_ATTRIBUTES)
    .children(
      h.rect.attrs({
        width: String(18),
        height: String(18),
        x: String(3),
        y: String(3),
        rx: String(2),
        ry: String(2)
      }),
      h.circle.attrs({ cx: String(9), cy: String(9), r: String(2) }),
      h.path.attr(
        "d",
        IMAGE_PATH
      )
    )

const reviewIcon = <Msg>(h: Html.H<Msg>, review: Review) => {
  if (
    review.kind === "html" ||
    (review.kind === "variants" &&
      review.options.some((option) => option.bundle !== undefined))
  ) {
    return appWindowIcon(h)
  }
  if (review.kind === "text") return fileTextIcon(h)
  if (review.kind === "video") return videoIcon(h)
  return imageIcon(h)
}

const rowMedia = <Msg>(h: Html.H<Msg>, review: Review) => {
  const shots = reviewThumbs(review, config.thumbnails.list)
  if (shots.length > 0) {
    return ItemMedia(h).children(
      shots.map((shot) =>
        h.img
          .key(shot.id)
          .class(CLASSES.thumb)
          .attr("src", shot.src)
          .attr("alt", "")
      )
    )
  }
  return ItemMedia(h, "icon").children(reviewIcon(h, review))
}

/**
 * The list of inbox reviews in Effect UI. It composes the public
 * `@easter-review-desk/ui-inbox-badges` and
 * `@easter-review-desk/ui-inbox-toolbar` entries with the shared item,
 * scroll area, empty state, button and keyboard hint packages, and reproduces
 * the original inbox list: the toolbar, the grouped rows with their media,
 * title, question and state badges, the starting and filtered empty states
 * with the clear-filters action, and the keyboard hint footer. The caller
 * owns the filter, supplies the grouped rows and every localized label, and
 * applies every reported change. The list holds only the search focus
 * request of its clear-filters action and focuses and reveals the selected
 * row when `rowFocusRequest` changes.
 */
export const InboxList = Html.component({
  name: "InboxList",
  props: InboxListProps,
  model: InboxListModel,
  message: InboxListMessage,
  events: InboxListEvents,
  restore: false
}).make({
  init: () => ({ searchFocusRequest: 0 }),
  onPropsChange: (props, previous) =>
    props.rowFocusRequest !== undefined &&
      props.rowFocusRequest !== previous.rowFocusRequest &&
      props.selectedId !== undefined
      ? InboxListMessage.FocusRowRequested({ reviewId: props.selectedId })
      : undefined,
  update: {
    ChangedQuery: ($, { query }) =>
      $.emit(InboxListEvents.ChangedQuery({ query })),
    ChangedKinds: ($, { kinds }) =>
      $.emit(InboxListEvents.ChangedKinds({ kinds })),
    ChangedScope: ($, { scope }) =>
      $.emit(InboxListEvents.ChangedScope({ scope })),
    ChangedGroupBy: ($, { groupBy }) =>
      $.emit(InboxListEvents.ChangedGroupBy({ groupBy })),
    ChangedOrder: ($, { order }) =>
      $.emit(InboxListEvents.ChangedOrder({ order })),
    ClearedIssueFilter: ($) =>
      $.emit(InboxListEvents.ClearedIssueFilter()),
    ClearedSessionFilter: ($) =>
      $.emit(InboxListEvents.ClearedSessionFilter()),
    PressedClearFilters: ($) =>
      $.evolve({
        searchFocusRequest: $.model.searchFocusRequest + 1
      }).emit(InboxListEvents.RequestedClearFilters()),
    FocusedRow: ($, { reviewId }) =>
      $.emit(InboxListEvents.FocusedRow({ reviewId })),
    SelectedRow: ($, { reviewId }) =>
      $.emit(InboxListEvents.SelectedRow({ reviewId })),
    OpenedRow: ($, { reviewId }) =>
      $.emit(InboxListEvents.RequestedOpenReview({ reviewId })),
    FocusRowRequested: ($, { reviewId }) =>
      $.run(focusRow(reviewId), revealRow(reviewId))
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const groups = props.groups
    const starting = isStartingFilter(props.filter)

    const clearButton = Button(h, {
      variant: "outline",
      onPress: InboxListMessage.PressedClearFilters()
    }).children(labels.clearFilters)

    const empty = Empty(h).children(
      EmptyHeader(h).children(
        EmptyTitle(h).children(starting ? labels.empty : labels.noMatch)
      ),
      starting
        ? undefined
        : EmptyContent(h).children(clearButton)
    )

    return h.section
      .class(CLASSES.root)
      .attr("aria-label", labels.inbox)
      .children(
        InboxToolbar(h, {
          props: {
            filter: props.filter,
            labels: labels.toolbar,
            ...(props.popup === undefined ? {} : { popup: props.popup }),
            searchFocusRequest: model.searchFocusRequest
          },
          onEmit: {
            ChangedQuery: ({ query }) =>
              InboxListMessage.ChangedQuery({ query }),
            ChangedKinds: ({ kinds }) =>
              InboxListMessage.ChangedKinds({ kinds }),
            ChangedScope: ({ scope }) =>
              InboxListMessage.ChangedScope({ scope }),
            ChangedGroupBy: ({ groupBy }) =>
              InboxListMessage.ChangedGroupBy({ groupBy }),
            ChangedOrder: ({ order }) =>
              InboxListMessage.ChangedOrder({ order }),
            ClearedIssueFilter: () =>
              InboxListMessage.ClearedIssueFilter(),
            ClearedSessionFilter: () =>
              InboxListMessage.ClearedSessionFilter()
          }
        }),
        ScrollArea(h, {
          class: CLASSES.scroll,
          children: [
            groups.length === 0 ? empty : undefined,
            ...groups.map((group) =>
              h.section
                .key(group.key)
                .class(CLASSES.group)
                .children(
                  group.label === ""
                    ? undefined
                    : h.h2
                        .class(CLASSES.heading)
                        .children(
                          group.label,
                          " (",
                          group.count,
                          ")"
                        ),
                  ItemGroup(h)
                    .attr("role", "group")
                    .children(
                      group.reviews.map(({ review, badges }) => {
                        const selected = review.id === props.selectedId
                        return Item(h, {
                          variant: selected ? "muted" : "default",
                          size: "sm"
                        })
                          .key(review.id)
                          .class(CLASSES.row)
                          .attr("id", ROW_PREFIX + review.id)
                          .attr("role", "button")
                          .attr(
                            "aria-current",
                            selected ? "true" : undefined
                          )
                          .attr("tabindex", String(0))
                          .ref(RowRef.at(review.id))
                          .on(
                            "focus",
                            InboxListMessage.FocusedRow({
                              reviewId: review.id
                            })
                          )
                          .on(
                            "click",
                            InboxListMessage.SelectedRow({
                              reviewId: review.id
                            })
                          )
                          .on(
                            "dblclick",
                            InboxListMessage.OpenedRow({
                              reviewId: review.id
                            })
                          )
                          .on(
                            "keydown",
                            ({ key }) =>
                              key === "Enter" || key === " "
                                ? InboxListMessage.OpenedRow({
                                    reviewId: review.id
                                  })
                                : undefined,
                            { preventDefault: true }
                          )
                          .children(
                            rowMedia(h, review),
                            ItemContent(h)
                              .class(CLASSES.content)
                              .children(
                                ItemTitle(h).children(review.title),
                                ItemDescription(h)
                                  .class(CLASSES.description)
                                  .children(review.question),
                                InboxBadges(h, {
                                  key: review.id,
                                  props: { review, labels: badges }
                                })
                              )
                          )
                      })
                    )
                )
            )
          ]
        }),
        h.div.class(CLASSES.footer).children(
          Kbd(h).children("J"),
          Kbd(h).children("↓"),
          " ",
          h.span.children(labels.next),
          Kbd(h).children("K"),
          Kbd(h).children("↑"),
          " ",
          h.span.children(labels.previous),
          Kbd(h).children(
            h.span.attr("aria-hidden", "true").children("⏎"),
            h.span.class(CLASSES.srOnly).children(labels.enter)
          ),
          " ",
          h.span.children(labels.open)
        )
      )
  }
})
