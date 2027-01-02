import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { findKeyHandler, keyEventPasses, keyWasHandled, screenTakesKey, type KeyFocus } from "@easter-review-desk/desk-navigation/lib/screen-keys"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { config } from "@easter-review-desk/review-state/config"
import {
  filterReviews,
  sortReviews
} from "@easter-review-desk/review-state/lib/review-logic"
import { reviewThumbs } from "@easter-review-desk/review-state/lib/review-view"
import { InboxBadgesLabels } from "@easter-review-desk/ui-inbox-badges/inbox-badges"
import {
  InboxList,
  InboxListGroup,
  InboxListLabels
} from "@easter-review-desk/ui-inbox-list/inbox-list"
import type { InboxListReview } from "@easter-review-desk/ui-inbox-list/inbox-list"
import {
  InboxPreview,
  InboxPreviewScreenshot
} from "@easter-review-desk/ui-inbox-preview/inbox-preview"
import {
  InboxFilter,
  InboxFilterGroupBy,
  InboxFilterKind,
  InboxFilterOrder,
  InboxFilterScope,
  InboxToolbarPopup
} from "@easter-review-desk/ui-inbox-toolbar/inbox-toolbar"
import { Resizable } from "@easter-review-desk/ui-resizable/resizable"

const CLASSES = {
  split: "review-desk-screen-inbox"
} as const

/**
 * One issue of the desk, used to build the issue group headings of the list.
 */
export const InboxIssue = Schema.Struct({
  key: Schema.String,
  title: Schema.String
})
export type InboxIssue = typeof InboxIssue.Type

/**
 * The initial split shares of the inbox screen from the caller's
 * configuration: the list share and the shared percentage minimum.
 */
export const InboxScreenLayout = Schema.Struct({
  firstPct: Schema.Number,
  minPct: Schema.Number
})
export type InboxScreenLayout = typeof InboxScreenLayout.Type

/**
 * The localized preview labels the caller supplies without the badge labels:
 * the preview section name, the options group name, the recommended badge and
 * the latest note heading. The open button and Enter hint labels are the list
 * labels.
 */
export const InboxScreenPreviewLabels = Schema.Struct({
  preview: Schema.NonEmptyString,
  options: Schema.NonEmptyString,
  recommended: Schema.NonEmptyString,
  latestNote: Schema.NonEmptyString
})
export type InboxScreenPreviewLabels = typeof InboxScreenPreviewLabels.Type

/**
 * Every localized text the caller supplies to the inbox screen: the list and
 * toolbar labels, the preview labels and the separator name of the split.
 */
export const InboxScreenLabels = Schema.Struct({
  list: InboxListLabels,
  preview: InboxScreenPreviewLabels,
  resize: Schema.NonEmptyString
})
export type InboxScreenLabels = typeof InboxScreenLabels.Type

/**
 * The starting filter of the inbox: waiting for the user, no query or kind
 * filter, grouped by issue in oldest-first order.
 */
export const initialInboxFilter: InboxFilter = {
  query: "",
  kinds: [],
  scope: "waiting-user",
  groupBy: "issue",
  order: "oldest"
}

/**
 * The screen operations the inbox screen reports to its parent: a filter
 * change, a selection change and a request to open a review. The parent owns
 * the filter, stores it and passes it back; the screen navigates nowhere
 * itself.
 */
export const InboxScreenEvents = UiSchema.TaggedEnum({
  ChangedFilter: { filter: InboxFilter },
  SelectedReview: { reviewId: Schema.NullOr(Schema.String) },
  RequestedOpenReview: { reviewId: Schema.String }
})
export type InboxScreenEvents = typeof InboxScreenEvents.Type

const InboxScreenPreviewEntry = Schema.Struct({
  review: Review,
  badges: InboxBadgesLabels,
  screenshots: Schema.Array(InboxPreviewScreenshot),
  latestWaiting: Schema.optional(Schema.NonEmptyString)
})
type InboxScreenPreviewEntry = typeof InboxScreenPreviewEntry.Type

const InboxScreenShellProps = Schema.Struct({
  filter: InboxFilter,
  wide: Schema.Boolean,
  layout: InboxScreenLayout,
  labels: InboxScreenLabels,
  groups: Schema.Array(InboxListGroup),
  previews: Schema.Array(InboxScreenPreviewEntry),
  popup: Schema.optional(InboxToolbarPopup)
})
type InboxScreenShellProps = typeof InboxScreenShellProps.Type

const InboxScreenModel = Schema.Struct({
  selectedId: Schema.NullOr(Schema.String),
  rowFocusRequest: Schema.Int
})

const InboxScreenMessage = UiSchema.TaggedEnum({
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
  OpenedRow: { reviewId: Schema.String },
  OpenedSelected: {},
  MovedSelection: { direction: Schema.Literals(["previous", "next"]) },
  RequestedIssueFilter: { issueKey: Schema.String },
  RequestedSessionFilter: { sessionId: Schema.String },
  ReconcileSelection: {}
})

const ALL_REVIEWS_KEY = "all"
const LIST_KEY = "list"
const PREVIEW_KEY = "preview"
const INBOX_KEYS = {
  j: "next",
  ArrowDown: "next",
  k: "previous",
  ArrowUp: "previous",
  Enter: "open"
} as const

const orderedReviewIds = (
  groups: ReadonlyArray<InboxListGroup>
): ReadonlyArray<string> =>
  groups.flatMap((group) =>
    group.reviews.map((entry) => entry.review.id)
  )

const selectedReviewId = (
  groups: ReadonlyArray<InboxListGroup>,
  selectedId: string | null
): string | null => {
  const ids = orderedReviewIds(groups)
  if (selectedId !== null && ids.includes(selectedId)) return selectedId
  return ids[0] ?? null
}

const clearIssueKey = (filter: InboxFilter): InboxFilter => ({
  query: filter.query,
  kinds: filter.kinds,
  ...(filter.sessionId === undefined ? {} : { sessionId: filter.sessionId }),
  scope: filter.scope,
  groupBy: filter.groupBy,
  order: filter.order
})

const clearSessionKey = (filter: InboxFilter): InboxFilter => ({
  query: filter.query,
  kinds: filter.kinds,
  ...(filter.issueKey === undefined ? {} : { issueKey: filter.issueKey }),
  scope: filter.scope,
  groupBy: filter.groupBy,
  order: filter.order
})

const inboxGroupFor = (
  review: Review,
  groupBy: InboxFilterGroupBy,
  issueTitles: ReadonlyMap<string, string>,
  kinds: InboxListLabels["toolbar"]["kinds"]
): { readonly key: string; readonly label: string } => {
  switch (groupBy) {
    case "issue": {
      const key = review.issueKey
      const title = issueTitles.get(key)
      return {
        key,
        label: title !== undefined && title !== "" ? `${key} ${title}` : key
      }
    }
    case "session":
      return { key: review.sessionId, label: review.sessionId }
    case "kind":
      return { key: review.kind, label: kinds[review.kind] }
    case "none":
      return { key: ALL_REVIEWS_KEY, label: "" }
  }
}

const createInboxShell = (focus: () => KeyFocus) => Html.component({
  name: "InboxScreen",
  props: InboxScreenShellProps,
  model: InboxScreenModel,
  message: InboxScreenMessage,
  events: InboxScreenEvents,
  restore: false
}).make({
  init: ($) => ({
    selectedId: selectedReviewId($.props.groups, null),
    rowFocusRequest: 0
  }),
  onPropsChange: () => InboxScreenMessage.ReconcileSelection(),
  update: {
    ChangedQuery: ($, { query }) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, query }
        })
      ),
    ChangedKinds: ($, { kinds }) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, kinds }
        })
      ),
    ChangedScope: ($, { scope }) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, scope }
        })
      ),
    ChangedGroupBy: ($, { groupBy }) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, groupBy }
        })
      ),
    ChangedOrder: ($, { order }) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, order }
        })
      ),
    ClearedIssueFilter: ($) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: clearIssueKey($.props.filter)
        })
      ),
    ClearedSessionFilter: ($) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: clearSessionKey($.props.filter)
        })
      ),
    RequestedClearFilters: ($) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({ filter: initialInboxFilter })
      ),
    RequestedIssueFilter: ($, { issueKey }) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, issueKey }
        })
      ),
    RequestedSessionFilter: ($, { sessionId }) =>
      $.emit(
        InboxScreenEvents.ChangedFilter({
          filter: { ...$.props.filter, sessionId }
        })
      ),
    FocusedRow: ($, { reviewId }) => {
      const current = selectedReviewId(
        $.props.groups,
        $.model.selectedId
      )
      if (current === reviewId) {
        return $.model.selectedId === reviewId
          ? $.model
          : $.evolve({ selectedId: reviewId })
      }
      if (!orderedReviewIds($.props.groups).includes(reviewId)) {
        return $.model
      }
      return $.evolve({ selectedId: reviewId }).emit(
        InboxScreenEvents.SelectedReview({ reviewId })
      )
    },
    SelectedRow: ($, { reviewId }) => {
      if (!$.props.wide) {
        return $.emit(
          InboxScreenEvents.RequestedOpenReview({ reviewId })
        )
      }
      const current = selectedReviewId(
        $.props.groups,
        $.model.selectedId
      )
      if (current === reviewId) {
        return $.model.selectedId === reviewId
          ? $.model
          : $.evolve({ selectedId: reviewId })
      }
      if (!orderedReviewIds($.props.groups).includes(reviewId)) {
        return $.model
      }
      return $.evolve({ selectedId: reviewId }).emit(
        InboxScreenEvents.SelectedReview({ reviewId })
      )
    },
    OpenedRow: ($, { reviewId }) =>
      $.emit(InboxScreenEvents.RequestedOpenReview({ reviewId })),
    OpenedSelected: ($) => {
      const selected = selectedReviewId(
        $.props.groups,
        $.model.selectedId
      )
      return selected === null
        ? $.model
        : $.emit(
            InboxScreenEvents.RequestedOpenReview({
              reviewId: selected
            })
          )
    },
    MovedSelection: ($, { direction }) => {
      const current = selectedReviewId(
        $.props.groups,
        $.model.selectedId
      )
      if (current === null) return $.model
      const ids = orderedReviewIds($.props.groups)
      const index = ids.indexOf(current)
      const target = ids[index + (direction === "next" ? 1 : -1)]
      if (target === undefined) return $.model
      return $.evolve({
        selectedId: target,
        rowFocusRequest: $.model.rowFocusRequest + 1
      }).emit(InboxScreenEvents.SelectedReview({ reviewId: target }))
    },
    ReconcileSelection: ($) => {
      const next = selectedReviewId($.props.groups, $.model.selectedId)
      if (next === $.model.selectedId) return $.model
      return $.evolve({ selectedId: next }).emit(
        InboxScreenEvents.SelectedReview({ reviewId: next })
      )
    }
  },
  subscriptions: ({ props, model }) => {
    if (selectedReviewId(props.groups, model.selectedId) === null) {
      return []
    }
    return [
      HtmlSubscription.onDocument(
        "keydown",
        (payload) => {
          const target = payload.editable ? "field" : focus()
          if (
            payload.modal ||
            keyWasHandled(payload.defaultPrevented, target) ||
            !screenTakesKey(payload.key, target) ||
            !keyEventPasses({
              key: payload.key, ctrlKey: payload.ctrl, metaKey: payload.meta,
              altKey: payload.alt, repeat: payload.repeat
            })
          ) return undefined
          const intent = findKeyHandler(INBOX_KEYS, payload.key)
          if (intent === undefined) return undefined
          if (intent === "open") {
            return InboxScreenMessage.OpenedSelected()
          }
          return InboxScreenMessage.MovedSelection({ direction: intent })
        },
        { preventDefault: true }
      )
    ]
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const selectedId = selectedReviewId(props.groups, model.selectedId)
    const list = InboxList(h, {
      key: LIST_KEY,
      props: {
        groups: props.groups,
        filter: props.filter,
        labels: labels.list,
        ...(selectedId === null ? {} : { selectedId }),
        ...(props.popup === undefined ? {} : { popup: props.popup }),
        rowFocusRequest: model.rowFocusRequest
      },
      onEmit: {
        ChangedQuery: ({ query }) =>
          InboxScreenMessage.ChangedQuery({ query }),
        ChangedKinds: ({ kinds }) =>
          InboxScreenMessage.ChangedKinds({ kinds }),
        ChangedScope: ({ scope }) =>
          InboxScreenMessage.ChangedScope({ scope }),
        ChangedGroupBy: ({ groupBy }) =>
          InboxScreenMessage.ChangedGroupBy({ groupBy }),
        ChangedOrder: ({ order }) =>
          InboxScreenMessage.ChangedOrder({ order }),
        ClearedIssueFilter: () =>
          InboxScreenMessage.ClearedIssueFilter(),
        ClearedSessionFilter: () =>
          InboxScreenMessage.ClearedSessionFilter(),
        RequestedClearFilters: () =>
          InboxScreenMessage.RequestedClearFilters(),
        FocusedRow: ({ reviewId }) =>
          InboxScreenMessage.FocusedRow({ reviewId }),
        SelectedRow: ({ reviewId }) =>
          InboxScreenMessage.SelectedRow({ reviewId }),
        RequestedOpenReview: ({ reviewId }) =>
          InboxScreenMessage.OpenedRow({ reviewId })
      }
    })
    if (!props.wide) return list
    const selectedEntry = selectedId === null
      ? undefined
      : props.previews.find(
          (entry) => entry.review.id === selectedId
        )
    const preview = selectedEntry === undefined
      ? undefined
      : InboxPreview(h, {
          key: PREVIEW_KEY,
          props: {
            review: selectedEntry.review,
            labels: {
              preview: labels.preview.preview,
              options: labels.preview.options,
              recommended: labels.preview.recommended,
              latestNote: labels.preview.latestNote,
              open: labels.list.open,
              enter: labels.list.enter,
              badges: selectedEntry.badges
            },
            screenshots: selectedEntry.screenshots,
            ...(selectedEntry.latestWaiting === undefined
              ? {}
              : { latestWaiting: selectedEntry.latestWaiting })
          },
          onEmit: {
            RequestedOpenReview: ({ reviewId }) =>
              InboxScreenMessage.OpenedRow({ reviewId }),
            RequestedIssueFilter: ({ issueKey }) =>
              InboxScreenMessage.RequestedIssueFilter({ issueKey }),
            RequestedSessionFilter: ({ sessionId }) =>
              InboxScreenMessage.RequestedSessionFilter({ sessionId })
          }
        })
    return h.div.class(CLASSES.split).children(
      Resizable(h, {
        panels: [
          {
            content: list,
            defaultSize: props.layout.firstPct,
            minSize: props.layout.minPct
          },
          {
            content: preview,
            defaultSize: 100 - props.layout.firstPct,
            minSize: props.layout.minPct
          }
        ],
        orientation: "horizontal",
        withHandle: true,
        handleLabel: labels.resize
      })
    )
  }
})

/**
 * The options of the inbox screen. The parent supplies the desk reviews and
 * issues, the current filter it owns, whether the layout is wide, the split
 * shares from its configuration, every localized label, the formatters of the
 * dynamic count, screenshot and waiting texts, the badge labels of each
 * review and the optional toolbar popup offsets. `onEmit` receives the typed
 * screen events; the parent applies the reported filter and opens the
 * requested review. The screen starts no request and reads no browser size.
 */
export interface InboxScreenOptions<Msg> {
  readonly reviews: ReadonlyArray<Review>
  readonly issues: ReadonlyArray<InboxIssue>
  readonly filter: InboxFilter
  readonly wide: boolean
  readonly layout: InboxScreenLayout
  readonly labels: InboxScreenLabels
  /** Formats a group count, such as `2`. */
  readonly formatCount: (total: number) => string
  /** Builds the localized screenshot alt text from the shot width. */
  readonly formatScreenshot: (width: number) => string
  /** Builds the localized badge labels of one review. */
  readonly reviewBadges: (review: Review) => InboxBadgesLabels
  /** Builds the localized waiting text of a comment timestamp. */
  readonly formatWaiting: (at: string) => string
  readonly popup?: InboxToolbarPopup | undefined
  readonly onEmit?:
    | View.Child.Options<
        InboxScreenShellProps,
        InboxScreenEvents,
        NoInfer<Msg>
      >["onEmit"]
    | undefined
}

/**
 * The inbox screen in Effect UI: the public `InboxList` and the public
 * `InboxPreview` beside it in the shared `Resizable` split on wide layouts,
 * or the list alone on narrow layouts. It filters, sorts and groups the
 * supplied reviews with the public review-state rules, prepares the badge,
 * screenshot and waiting texts through the caller's formatters, owns the
 * selected review and its keyboard navigation, and reports every filter,
 * selection and open request as a typed `InboxScreenEvents` event.
 */
export function createInboxScreen(focus: () => KeyFocus) {
  const InboxScreenShell = createInboxShell(focus)
  return function InboxScreen<Msg>(
    h: Html.H<Msg>,
    options: InboxScreenOptions<Msg>
  ) {
    const filter = options.filter
    const labels = options.labels
    const rows = filterReviews(options.reviews, {
      ...(filter.query === "" ? {} : { query: filter.query }),
      ...(filter.kinds.length === 0 ? {} : { kinds: [...filter.kinds] }),
      ...(filter.issueKey === undefined ? {} : { issueKey: filter.issueKey }),
      ...(filter.sessionId === undefined ? {} : { sessionId: filter.sessionId }),
      ...(filter.scope === "all" ? {} : { statuses: [filter.scope] })
    })
    const sorted = sortReviews(rows, filter.order)
    const issueTitles = new Map<string, string>(
      options.issues.map((issue) => [issue.key, issue.title] as const)
    )
    const badgesById = new Map<string, InboxBadgesLabels>()
    const badgesFor = (review: Review): InboxBadgesLabels => {
      const existing = badgesById.get(review.id)
      if (existing !== undefined) return existing
      const created = options.reviewBadges(review)
      badgesById.set(review.id, created)
      return created
    }
    const groupMap = new Map<string, {
      readonly key: string
      readonly label: string
      readonly reviews: Array<InboxListReview>
    }>()
    for (const review of sorted) {
      const { key, label } = inboxGroupFor(
        review,
        filter.groupBy,
        issueTitles,
        labels.list.toolbar.kinds
      )
      const item: InboxListReview = { review, badges: badgesFor(review) }
      const existing = groupMap.get(key)
      if (existing !== undefined) {
        existing.reviews.push(item)
      } else {
        groupMap.set(key, { key, label, reviews: [item] })
      }
    }
    const groups: Array<InboxListGroup> = [...groupMap.values()].map(
      (group) => ({
        key: group.key,
        label: group.label,
        count: group.label === ""
          ? ""
          : options.formatCount(group.reviews.length),
        reviews: group.reviews
      })
    )
    const previews: Array<InboxScreenPreviewEntry> = sorted.map((review) => {
      const newest = review.comments.at(-1)
      const latestWaiting = newest === undefined
        ? undefined
        : options.formatWaiting(newest.at)
      return {
        review,
        badges: badgesFor(review),
        screenshots: reviewThumbs(review, config.thumbnails.preview).map(
          (shot) => ({
            id: shot.id,
            src: shot.src,
            alt: options.formatScreenshot(shot.width)
          })
        ),
        ...(latestWaiting === undefined ? {} : { latestWaiting })
      }
    })
    const props: InboxScreenShellProps = {
      filter,
      wide: options.wide,
      layout: options.layout,
      labels,
      groups,
      previews,
      ...(options.popup === undefined ? {} : { popup: options.popup })
    }
    return InboxScreenShell(h, {
      props,
      ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit })
    })
  }
}
