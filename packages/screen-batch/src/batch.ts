import { Schema } from "effect"
import { Command as EffectCommand, UiSchema } from "effect/ui"
import type { Component, View } from "effect/ui"
import {
  classifyKeyFocus,
  keyEventPasses,
  screenTakesKey
} from "@easter-review-desk/desk-navigation/lib/screen-keys"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Frame } from "@easter-review-desk/domain-schemas/media"
import { Batch, Outcome } from "@easter-review-desk/domain-schemas/review"
import {
  batchChrome,
  batchProgress,
  batchWidths,
  decidedFrames,
  markersOfFrame,
  nextOpenFrameId,
  openFrames,
  selectedFrame,
  visibleFrames,
  type BatchReview
} from "@easter-review-desk/review-state/lib/batch-view"
import {
  BatchToolbar,
  BatchToolbarLabels,
  BatchWidth,
  FrameGrid,
  FrameGridLabels
} from "@easter-review-desk/ui-batch-parts/batch-parts"
import {
  BatchDetail,
  BatchDetailEdit,
  BatchDetailLabels,
  BatchDetailMark,
  BatchDetailNote
} from "@easter-review-desk/ui-batch-detail/batch-detail"
import {
  BatchResult,
  BatchResultLabels
} from "@easter-review-desk/ui-batch-result/batch-result"
import { MarkChange } from "@easter-review-desk/ui-mark-editor/mark-editor"
import {
  MarkPen,
  MarkerRect
} from "@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay"
import {
  ReviewDecisionSummary
} from "@easter-review-desk/ui-review-decision/review-decision"
import {
  ReviewCommentEntry,
  ReviewDetailsPopup,
  ReviewFactsFields,
  ReviewRoundEntry
} from "@easter-review-desk/ui-review-details/review-details"
import {
  ReviewFrame,
  ReviewFrameLabels,
  ReviewFrameLayout,
  ReviewFramePopup,
  ReviewFrameStateProvider,
  ReviewQueueEntry,
  useMaximized,
  type ReviewFrameOptions,
  type ReviewFrameState
} from "@easter-review-desk/ui-review-frame/review-frame"
import {
  ReviewSidePanel,
  ReviewSidePanelLabels,
  ReviewSidePanelTab,
  type ReviewSidePanelOptions
} from "@easter-review-desk/ui-review-side-panel/review-side-panel"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"

const TAB_INDEX = "-1"

const CLASSES = {
  root: "review-desk-batch",
  body: "review-desk-batch-body",
  bodyColumns: "review-desk-batch-body-columns",
  bodyFill: "review-desk-batch-body-fill",
  detailScroll: "review-desk-batch-detail-scroll",
  detailScrollFull: "review-desk-batch-detail-scroll-full",
  detailScrollWide: "review-desk-batch-detail-scroll-wide",
  detailScrollNarrow: "review-desk-batch-detail-scroll-narrow",
  detailContent: "review-desk-batch-detail-content",
  fields: "review-desk-batch-fields"
} as const

const DETAIL_REGION_NAME = "BatchDetailRegion"
const DetailRegion = Html.ref(DETAIL_REGION_NAME, "div")
const focusDetail = HtmlCommand.Focus.make({ ref: DetailRegion }).pipe(
  EffectCommand.asNoop
)

const KEY_SEPARATOR = "\u0000"

const frameLabelKey = (page: string, width: number): string =>
  page + KEY_SEPARATOR + String(width)

const markerTargetKey = (n: number, label: string): string =>
  String(n) + KEY_SEPARATOR + label

export const BatchScreenLabels = Schema.Struct({
  toolbar: BatchToolbarLabels,
  grid: FrameGridLabels,
  detail: BatchDetailLabels,
  result: BatchResultLabels
})
export type BatchScreenLabels = typeof BatchScreenLabels.Type

export const BatchScreenConfig = Schema.Struct({
  initialWidth: BatchWidth,
  acceptKey: Schema.String,
  editKey: Schema.String,
  cancelKey: Schema.String
})
export type BatchScreenConfig = typeof BatchScreenConfig.Type

/**
 * The operations and edits the batch screen reports to its parent. The parent
 * applies saved frames, markers and decisions to the review it passes back,
 * stores the selected side-panel tab and comment text, and performs every
 * write and navigation.
 */
export const BatchScreenEvents = UiSchema.TaggedEnum({
  ReportedDraft: { active: Schema.Boolean },
  RequestedOpenReview: { reviewId: Schema.String },
  RequestedBack: {},
  SelectedTab: { tab: ReviewSidePanelTab },
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  },
  ChangedNote: { note: Schema.String },
  ChangedComment: { text: Schema.String },
  RequestedComment: { text: Schema.String },
  RequestedSaveNote: {
    frameId: Schema.String,
    note: Schema.String
  },
  RequestedSaveMark: {
    frameId: Schema.String,
    note: Schema.String,
    rect: MarkerRect,
    pen: MarkPen
  },
  RequestedUpdateMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  },
  RequestedDeleteMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String
  },
  RequestedAccept: { frameId: Schema.String },
  RequestedAcceptRemaining: {},
  RequestedFinish: {}
})
export type BatchScreenEvents = typeof BatchScreenEvents.Type

const WidthLabel = Schema.Struct({
  width: Schema.Number,
  label: Schema.String
})
type WidthLabel = typeof WidthLabel.Type

const KeyLabel = Schema.Struct({
  key: Schema.String,
  label: Schema.String
})
type KeyLabel = typeof KeyLabel.Type

const CountLabel = Schema.Struct({
  count: Schema.Number,
  label: Schema.String
})
type CountLabel = typeof CountLabel.Type

const BatchScreenText = Schema.Struct({
  progressLabel: Schema.String,
  widthLabels: Schema.Array(WidthLabel),
  frameLabels: Schema.Array(KeyLabel),
  selectLabels: Schema.Array(KeyLabel),
  zoomLabels: Schema.Array(KeyLabel),
  returnLabels: Schema.Array(KeyLabel),
  markTargets: Schema.Array(KeyLabel),
  markTexts: Schema.Array(KeyLabel),
  markEdits: Schema.Array(KeyLabel),
  markDeletes: Schema.Array(KeyLabel),
  clearBoth: Schema.Array(CountLabel),
  clearMarks: Schema.Array(CountLabel),
  remainingLabel: Schema.String,
  reviewedLabel: Schema.String
})
type BatchScreenText = typeof BatchScreenText.Type

const CountedTab = Schema.Tuple([
  Schema.String,
  Schema.NonEmptyString,
  Schema.String
])
type CountedTab = typeof CountedTab.Type

const BatchScreenFrameProps = Schema.Struct({
  reviews: Schema.Array(ReviewQueueEntry),
  wide: Schema.Boolean,
  layout: ReviewFrameLayout,
  labels: ReviewFrameLabels,
  positionLabels: Schema.Array(Schema.String),
  waitingLabel: Schema.String,
  focusReady: Schema.Boolean,
  popup: Schema.optional(ReviewFramePopup),
  hasLowerPanel: Schema.Boolean
})
type BatchScreenFrameProps = typeof BatchScreenFrameProps.Type

const BatchScreenSidePanelProps = Schema.Struct({
  labels: ReviewSidePanelLabels,
  initialTab: ReviewSidePanelTab,
  decision: Schema.optional(Decision),
  decisionSummary: Schema.optional(ReviewDecisionSummary),
  decisionSending: Schema.optional(Schema.Boolean),
  decisionBlocked: Schema.optional(Schema.Boolean),
  comments: Schema.Array(ReviewCommentEntry),
  commentText: Schema.String,
  commentSending: Schema.optional(Schema.Boolean),
  rounds: Schema.Array(ReviewRoundEntry),
  facts: ReviewFactsFields,
  popup: Schema.optional(ReviewDetailsPopup),
  commentsTab: CountedTab,
  roundsTab: CountedTab
})
type BatchScreenSidePanelProps = typeof BatchScreenSidePanelProps.Type

const BatchScreenShellProps = Schema.Struct({
  review: Batch,
  frame: BatchScreenFrameProps,
  sidePanel: BatchScreenSidePanelProps,
  labels: BatchScreenLabels,
  config: BatchScreenConfig,
  text: BatchScreenText,
  busy: Schema.Boolean,
  blocked: Schema.Boolean
})
type BatchScreenShellProps = typeof BatchScreenShellProps.Type

const BatchLayoutLabels = Schema.Struct({
  toolbar: BatchToolbarLabels,
  grid: FrameGridLabels,
  detail: BatchDetailLabels
})
type BatchLayoutLabels = typeof BatchLayoutLabels.Type

const BatchLayoutProps = Schema.Struct({
  review: Batch,
  wide: Schema.Boolean,
  width: BatchWidth,
  selectedId: Schema.optional(Schema.String),
  free: Schema.Boolean,
  busy: Schema.Boolean,
  pending: Schema.Boolean,
  mark: Schema.NullOr(BatchDetailMark),
  edit: Schema.NullOr(BatchDetailEdit),
  note: Schema.NullOr(BatchDetailNote),
  acceptKey: Schema.String,
  editKey: Schema.String,
  cancelKey: Schema.String,
  focusToken: Schema.Number,
  labels: BatchLayoutLabels,
  text: BatchScreenText
})
type BatchLayoutProps = typeof BatchLayoutProps.Type

const BatchLayoutEvents = UiSchema.TaggedEnum({
  RequestedWidth: { width: BatchWidth },
  SelectedFrame: { frameId: Schema.String },
  ChangedMark: { mark: Schema.NullOr(BatchDetailMark) },
  ChangedEdit: { edit: Schema.NullOr(BatchDetailEdit) },
  ChangedNote: { note: Schema.NullOr(BatchDetailNote) },
  RequestedFocusDetail: {},
  RequestedAdvance: { frameId: Schema.String },
  RequestedSaveNote: {
    frameId: Schema.String,
    note: Schema.String
  },
  RequestedSaveMark: {
    frameId: Schema.String,
    note: Schema.String,
    rect: MarkerRect,
    pen: MarkPen
  },
  RequestedUpdateMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  },
  RequestedDeleteMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String
  },
  RequestedAccept: { frameId: Schema.String }
})
type BatchLayoutEvents = typeof BatchLayoutEvents.Type

const BatchLayoutMessage = UiSchema.TaggedEnum({
  FocusDetail: {},
  RequestedWidth: { width: BatchWidth },
  SelectedFrame: { frameId: Schema.String },
  ChangedMark: { mark: Schema.NullOr(BatchDetailMark) },
  ChangedEdit: { edit: Schema.NullOr(BatchDetailEdit) },
  ChangedNote: { note: Schema.NullOr(BatchDetailNote) },
  RequestedFocusDetail: {},
  RequestedAdvance: { frameId: Schema.String },
  RequestedSaveNote: {
    frameId: Schema.String,
    note: Schema.String
  },
  RequestedSaveMark: {
    frameId: Schema.String,
    note: Schema.String,
    rect: MarkerRect,
    pen: MarkPen
  },
  RequestedUpdateMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  },
  RequestedDeleteMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String
  },
  RequestedAccept: { frameId: Schema.String }
})
type BatchLayoutMessage = typeof BatchLayoutMessage.Type

const PendingRequest = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("note"),
    frameId: Schema.String,
    note: Schema.String
  }),
  Schema.Struct({
    kind: Schema.Literal("mark"),
    frameId: Schema.String,
    previousIds: Schema.Array(Schema.String),
    note: Schema.String,
    rect: MarkerRect,
    pen: MarkPen
  }),
  Schema.Struct({
    kind: Schema.Literal("edit"),
    frameId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  }),
  Schema.Struct({
    kind: Schema.Literal("delete"),
    frameId: Schema.String,
    markerId: Schema.String
  }),
  Schema.Struct({ kind: Schema.Literal("accept"), frameId: Schema.String })
])
type PendingRequest = typeof PendingRequest.Type

// An incoming snapshot can also contain another reviewer's work.
const containsResult = (review: BatchReview, request: PendingRequest): boolean => {
  const frame = review.frames.find(({ id }) => id === request.frameId)
  if (frame === undefined) return false
  const markers = markersOfFrame(review, frame.id)
  switch (request.kind) {
    case "note":
      return frame.verdict === "change" && frame.note === request.note.trim()
    case "mark":
      return markers.some((marker) =>
        marker.author === "user" && !request.previousIds.includes(marker.id) &&
        marker.note === request.note.trim() && marker.color === request.pen.color &&
        marker.shape === request.pen.shape && marker.x === request.rect.x &&
        marker.y === request.rect.y && marker.w === request.rect.w && marker.h === request.rect.h
      )
    case "edit":
      return markers.some((marker) =>
        marker.id === request.markerId && marker.note === request.change.note.trim() &&
        (request.change.color === undefined || marker.color === request.change.color) &&
        (request.change.shape === undefined || marker.shape === request.change.shape)
      )
    case "delete":
      return !markers.some((marker) => marker.id === request.markerId)
    case "accept":
      return frame.verdict === "ok" && !frame.note && markers.every((marker) => marker.author !== "user")
  }
}

const BatchScreenModel = Schema.Struct({
  width: BatchWidth,
  selectedId: Schema.NullOr(Schema.String),
  mark: Schema.NullOr(BatchDetailMark),
  edit: Schema.NullOr(BatchDetailEdit),
  note: Schema.NullOr(BatchDetailNote),
  pendingRequest: Schema.NullOr(PendingRequest),
  focusToken: Schema.Number
})
type BatchScreenModel = typeof BatchScreenModel.Type

const BatchScreenMessage = UiSchema.TaggedEnum({
  ResetReview: { wasWaiting: Schema.Boolean },
  PropsSynced: {
    wasWaiting: Schema.Boolean,
    contentChanged: Schema.Boolean,
    pendingSettled: Schema.Boolean
  },
  MovedSelection: { offset: Schema.Number },
  BlockedKey: {},
  ToolbarRequestedWidth: { width: BatchWidth },
  GridSelectedFrame: { frameId: Schema.String },
  DetailChangedMark: { mark: Schema.NullOr(BatchDetailMark) },
  DetailChangedEdit: { edit: Schema.NullOr(BatchDetailEdit) },
  DetailChangedNote: { note: Schema.NullOr(BatchDetailNote) },
  DetailRequestedFocusDetail: {},
  DetailRequestedAdvance: { frameId: Schema.String },
  DetailRequestedSaveNote: {
    frameId: Schema.String,
    note: Schema.String
  },
  DetailRequestedSaveMark: {
    frameId: Schema.String,
    note: Schema.String,
    rect: MarkerRect,
    pen: MarkPen
  },
  DetailRequestedUpdateMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  },
  DetailRequestedDeleteMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String
  },
  DetailRequestedAccept: { frameId: Schema.String },
  ResultRequestedAcceptRemaining: {},
  ResultRequestedFinish: {},
  ResultSelectedFrame: { frameId: Schema.String },
  FrameOpenedReview: { reviewId: Schema.String },
  FrameRequestedBack: {},
  PanelSelectedTab: { tab: ReviewSidePanelTab },
  PanelRequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  },
  PanelChangedDecisionNote: { note: Schema.String },
  PanelChangedComment: { text: Schema.String },
  PanelRequestedComment: { text: Schema.String }
})
type BatchScreenMessage = typeof BatchScreenMessage.Type

const lookupWidthLabel = (
  entries: ReadonlyArray<WidthLabel>,
  width: number
): string | undefined => {
  for (const entry of entries) {
    if (entry.width === width) return entry.label
  }
  return undefined
}

const lookupKeyLabel = (
  entries: ReadonlyArray<KeyLabel>,
  key: string
): string | undefined => {
  for (const entry of entries) {
    if (entry.key === key) return entry.label
  }
  return undefined
}

const lookupCountLabel = (
  entries: ReadonlyArray<CountLabel>,
  count: number
): string | undefined => {
  for (const entry of entries) {
    if (entry.count === count) return entry.label
  }
  return undefined
}

const chooseInitialWidth = (
  review: BatchReview,
  initialWidth: BatchWidth
): BatchWidth => {
  if (
    typeof initialWidth === "number" &&
    review.frames.some((frame) => frame.shot.width === initialWidth)
  ) {
    return initialWidth
  }
  return "all"
}

const initialModel = (
  props: BatchScreenShellProps,
  focusToken: number
): BatchScreenModel => {
  const width = chooseInitialWidth(props.review, props.config.initialWidth)
  const selected = selectedFrame(visibleFrames(props.review, width), undefined)
  return {
    width,
    selectedId: selected?.id ?? null,
    mark: null,
    edit: null,
    note: null,
    pendingRequest: null,
    focusToken
  }
}

interface BatchDerivedState {
  readonly waiting: boolean
  readonly visible: Frame[]
  readonly selected: Frame | undefined
  readonly list: Frame[]
  readonly draftFrameId: string | undefined
  readonly draftLocked: boolean
  readonly free: boolean
}

const hasDraft = (model: BatchScreenModel) =>
  model.mark !== null || model.edit !== null || model.note !== null || model.pendingRequest !== null

const changeDraft = (
  $: Component.Update<BatchScreenModel, BatchScreenMessage, BatchScreenEvents, BatchScreenShellProps>,
  change: Partial<BatchScreenModel>,
  wasWaiting = $.props.review.status === "waiting-user"
) => {
  const next = { ...$.model, ...change }
  const active = $.props.review.status === "waiting-user" && hasDraft(next)
  const step = $.set(next)
  return active === (wasWaiting && hasDraft($.model))
    ? step
    : step.emit(BatchScreenEvents.ReportedDraft({ active }))
}

const deriveState = (
  props: BatchScreenShellProps,
  model: BatchScreenModel
): BatchDerivedState => {
  const waiting = props.review.status === "waiting-user"
  const activeDraft = waiting ? model.mark ?? model.edit ?? model.note : null
  const activePending = waiting ? model.pendingRequest : null
  const draftFrameId = (activeDraft ?? activePending)?.frameId
  const visible = visibleFrames(props.review, model.width)
  const selected = selectedFrame(
    visible,
    draftFrameId ?? model.selectedId ?? undefined
  )
  const list = openFrames(visible, selected?.id)
  const draftLocked = waiting && hasDraft(model)
  const free = !draftLocked && !props.busy
  return {
    waiting,
    visible,
    selected,
    list,
    draftFrameId,
    draftLocked,
    free
  }
}

const BatchViewerLayout = Html.component({
  name: "BatchViewerLayout",
  props: BatchLayoutProps,
  model: Schema.Null,
  message: BatchLayoutMessage,
  events: BatchLayoutEvents,
  reads: {
    reviewFrame: {
      provider: ReviewFrameStateProvider,
      onChange: (state: ReviewFrameState) =>
        state.maximized ? BatchLayoutMessage.FocusDetail() : undefined
    }
  },
  restore: false
}).make({
  init: () => null,
  onPropsChange: (props, previous) =>
    props.focusToken === previous.focusToken
      ? undefined
      : BatchLayoutMessage.FocusDetail(),
  update: {
    FocusDetail: ($) => $.set($.model).run(focusDetail),
    RequestedWidth: ($, { width }) =>
      $.emit(BatchLayoutEvents.RequestedWidth({ width })),
    SelectedFrame: ($, { frameId }) =>
      $.emit(BatchLayoutEvents.SelectedFrame({ frameId })),
    ChangedMark: ($, { mark }) =>
      $.emit(BatchLayoutEvents.ChangedMark({ mark })),
    ChangedEdit: ($, { edit }) =>
      $.emit(BatchLayoutEvents.ChangedEdit({ edit })),
    ChangedNote: ($, { note }) =>
      $.emit(BatchLayoutEvents.ChangedNote({ note })),
    RequestedFocusDetail: ($) =>
      $.emit(BatchLayoutEvents.RequestedFocusDetail()),
    RequestedAdvance: ($, { frameId }) =>
      $.emit(BatchLayoutEvents.RequestedAdvance({ frameId })),
    RequestedSaveNote: ($, { frameId, note }) =>
      $.emit(BatchLayoutEvents.RequestedSaveNote({ frameId, note })),
    RequestedSaveMark: ($, { frameId, note, rect, pen }) =>
      $.emit(
        BatchLayoutEvents.RequestedSaveMark({ frameId, note, rect, pen })
      ),
    RequestedUpdateMark: ($, { reviewId, frameId, markerId, change }) =>
      $.emit(
        BatchLayoutEvents.RequestedUpdateMark({
          reviewId,
          frameId,
          markerId,
          change
        })
      ),
    RequestedDeleteMark: ($, { reviewId, frameId, markerId }) =>
      $.emit(
        BatchLayoutEvents.RequestedDeleteMark({
          reviewId,
          frameId,
          markerId
        })
      ),
    RequestedAccept: ($, { frameId }) =>
      $.emit(BatchLayoutEvents.RequestedAccept({ frameId }))
  },
  view: (h) => {
    const props = h.props
    const maximized = useMaximized(h)
    const chrome = batchChrome(maximized)
    const columns = props.wide && chrome.list
    const frames = visibleFrames(props.review, props.width)
    const selected = selectedFrame(frames, props.selectedId)
    const list = openFrames(frames, selected?.id)
    const widthFormatter = (width: number): string =>
      lookupWidthLabel(props.text.widthLabels, width) ?? ""
    const frameLabelFormatter = (page: string, width: number): string =>
      lookupKeyLabel(props.text.frameLabels, frameLabelKey(page, width)) ?? ""
    const selectLabelFormatter = (page: string, width: number): string =>
      lookupKeyLabel(props.text.selectLabels, frameLabelKey(page, width)) ?? ""
    const toolbar = chrome.toolbar
      ? BatchToolbar(h, {
          review: props.review,
          width: props.width,
          disabled: !props.free,
          labels: props.labels.toolbar,
          progressLabel: props.text.progressLabel,
          formatWidth: widthFormatter,
          onEmit: {
            RequestedWidth: ({ width }) =>
              BatchLayoutMessage.RequestedWidth({ width })
          }
        })
      : undefined
    const grid = FrameGrid(h, {
      frames: list,
      ...(selected === undefined ? {} : { selectedId: selected.id }),
      wide: props.wide,
      selectionDisabled: !props.free,
      labels: props.labels.grid,
      formatWidth: widthFormatter,
      formatFrameLabel: frameLabelFormatter,
      formatSelectLabel: selectLabelFormatter,
      onEmit: {
        SelectedFrame: ({ frameId }) =>
          BatchLayoutMessage.SelectedFrame({ frameId })
      }
    })
    const detail =
      selected === undefined
        ? undefined
        : BatchDetail(h, {
            key: props.review.id + ":" + selected.id,
            review: props.review,
            frame: selected,
            mark: props.mark?.frameId === selected.id ? props.mark : null,
            edit: props.edit?.frameId === selected.id ? props.edit : null,
            note: props.note?.frameId === selected.id ? props.note : null,
            pending: props.pending,
            acceptKey: props.acceptKey,
            editKey: props.editKey,
            cancelKey: props.cancelKey,
            labels: props.labels.detail,
            formatWidth: widthFormatter,
            formatFrameLabel: frameLabelFormatter,
            formatMarkTarget: (n, label) =>
              lookupKeyLabel(
                props.text.markTargets,
                markerTargetKey(n, label)
              ) ?? "",
            formatMarkText: (n) =>
              lookupKeyLabel(props.text.markTexts, String(n)) ?? "",
            formatMarkEditLabel: (n) =>
              lookupKeyLabel(props.text.markEdits, String(n)) ?? "",
            formatMarkDeleteLabel: (n) =>
              lookupKeyLabel(props.text.markDeletes, String(n)) ?? "",
            formatClearBoth: (count) =>
              lookupCountLabel(props.text.clearBoth, count) ?? "",
            formatClearMarks: (count) =>
              lookupCountLabel(props.text.clearMarks, count) ?? "",
            onEmit: {
              ChangedMark: ({ mark }) =>
                BatchLayoutMessage.ChangedMark({ mark }),
              ChangedEdit: ({ edit }) =>
                BatchLayoutMessage.ChangedEdit({ edit }),
              ChangedNote: ({ note }) =>
                BatchLayoutMessage.ChangedNote({ note }),
              RequestedFocusDetail: () =>
                BatchLayoutMessage.RequestedFocusDetail(),
              RequestedAdvance: ({ frameId }) =>
                BatchLayoutMessage.RequestedAdvance({ frameId }),
              RequestedSaveNote: ({ frameId, note }) =>
                BatchLayoutMessage.RequestedSaveNote({ frameId, note }),
              RequestedSaveMark: ({ frameId, note, rect, pen }) =>
                BatchLayoutMessage.RequestedSaveMark({
                  frameId,
                  note,
                  rect,
                  pen
                }),
              RequestedUpdateMark: ({
                reviewId,
                frameId,
                markerId,
                change
              }) =>
                BatchLayoutMessage.RequestedUpdateMark({
                  reviewId,
                  frameId,
                  markerId,
                  change
                }),
              RequestedDeleteMark: ({ reviewId, frameId, markerId }) =>
                BatchLayoutMessage.RequestedDeleteMark({
                  reviewId,
                  frameId,
                  markerId
                }),
              RequestedAccept: ({ frameId }) =>
                BatchLayoutMessage.RequestedAccept({ frameId })
            }
          })
    const detailScroll = ScrollArea(h, {
      class: Html.classNames(
        CLASSES.detailScroll,
        columns && CLASSES.detailScrollFull,
        props.wide && !chrome.list && CLASSES.detailScrollWide,
        !props.wide && CLASSES.detailScrollNarrow
      ),
      children: [
        h.div
          .ref(DetailRegion)
          .class(CLASSES.detailContent)
          .attr("data-batch-detail", "true")
          .attr("tabindex", TAB_INDEX)
          .children(
            h.fieldset
              .class(CLASSES.fields)
              .attr("disabled", props.busy ? "" : undefined)
              .children(detail)
          )
      ]
    })
    return h.div.class(CLASSES.root).children(
      chrome.toolbar ? toolbar : undefined,
      h.div
        .class(
          Html.classNames(
            CLASSES.body,
            columns && CLASSES.bodyColumns,
            props.wide && !chrome.list && CLASSES.bodyFill
          )
        )
        .children(
          chrome.list ? grid : undefined,
          detailScroll
        )
    )
  }
})

const createBatchShell = (activeElement: () => Element | null) => Html.component({
  name: "BatchScreen",
  props: BatchScreenShellProps,
  model: BatchScreenModel,
  message: BatchScreenMessage,
  events: BatchScreenEvents,
  slots: ["lowerPanel"],
  restore: false
}).make({
  init: ($) => initialModel($.props, 0),
  onPropsChange: (props, previous) => {
    const wasWaiting = previous.review.status === "waiting-user"
    if (props.review.id !== previous.review.id) {
      return BatchScreenMessage.ResetReview({ wasWaiting })
    }
    const contentChanged =
      props.review.frames !== previous.review.frames ||
      props.review.markers !== previous.review.markers
    const pendingSettled = previous.busy && !props.busy
    if (!contentChanged && !pendingSettled && props.review.status === previous.review.status) return undefined
    return BatchScreenMessage.PropsSynced({ contentChanged, pendingSettled, wasWaiting })
  },
  update: {
    ResetReview: ($, { wasWaiting }) =>
      changeDraft($, initialModel($.props, $.model.focusToken), wasWaiting),
    PropsSynced: ($, { contentChanged, pendingSettled, wasWaiting }) => {
      let model: BatchScreenModel = $.model
      const pending = model.pendingRequest
      const review = $.props.review
      const pinned = model.mark ?? model.edit ?? model.note ?? pending
      if (pinned && !review.frames.some(frame => frame.id === pinned.frameId)) {
        model = { ...model, mark: null, edit: null, note: null, pendingRequest: null }
      } else if (pending !== null && contentChanged && containsResult(review, pending)) {
        model = { ...model, pendingRequest: null }
        if (pending.kind === "note") model = { ...model, note: null }
        if (pending.kind === "mark" || pending.kind === "edit") {
          model = { ...model, mark: null, edit: null, focusToken: model.focusToken + 1 }
        }
      } else if (pendingSettled) {
        model = { ...model, pendingRequest: null }
      }
      const edit = model.edit
      if (edit !== null && !review.markers.some(marker => marker.id === edit.id && marker.frameId === edit.frameId)) {
        model = { ...model, edit: null }
      }
      if (contentChanged) {
        const state = deriveState($.props, model)
        model = { ...model, selectedId: state.selected?.id ?? null }
      }
      return changeDraft($, model, wasWaiting)
    },
    MovedSelection: ($, { offset }) => {
      const state = deriveState($.props, $.model)
      if (!state.free || state.selected === undefined) return $.model
      const selectedId = state.selected.id
      const index = state.list.findIndex((frame) => frame.id === selectedId)
      const next = state.list[index + offset]
      if (next === undefined) return $.model
      return $.evolve({
        selectedId: next.id,
        focusToken: $.model.focusToken + 1
      })
    },
    BlockedKey: ($) => $.model,
    ToolbarRequestedWidth: ($, { width }) => {
      const state = deriveState($.props, $.model)
      if (!state.free) return $.model
      const visible = visibleFrames($.props.review, width)
      const selected = selectedFrame(
        visible,
        state.draftFrameId ?? $.model.selectedId ?? undefined
      )
      return $.evolve({
        width,
        selectedId: selected?.id ?? null
      })
    },
    GridSelectedFrame: ($, { frameId }) => {
      const state = deriveState($.props, $.model)
      if (!state.free) return $.model
      return $.evolve({
        selectedId: frameId,
        focusToken: $.model.focusToken + 1
      })
    },
    DetailChangedMark: ($, { mark }) => changeDraft($, { mark }),
    DetailChangedEdit: ($, { edit }) => changeDraft($, { edit }),
    DetailChangedNote: ($, { note }) => changeDraft($, { note }),
    DetailRequestedFocusDetail: ($) =>
      $.evolve({ focusToken: $.model.focusToken + 1 }),
    DetailRequestedAdvance: ($, { frameId }) => {
      const state = deriveState($.props, $.model)
      const nextId = nextOpenFrameId(state.visible, frameId)
      // This event acknowledges the accepted frame even if busy clears later.
      if (!state.draftLocked && nextId !== undefined) {
        return $.evolve({
          selectedId: nextId,
          focusToken: $.model.focusToken + 1
        })
      }
      return $.evolve({ focusToken: $.model.focusToken + 1 })
    },
    DetailRequestedSaveNote: ($, { frameId, note }) =>
      changeDraft($, {
        pendingRequest: { kind: "note", frameId, note }
      }).emit(BatchScreenEvents.RequestedSaveNote({ frameId, note })),
    DetailRequestedSaveMark: ($, { frameId, note, rect, pen }) =>
      changeDraft($, {
        pendingRequest: {
          kind: "mark", frameId, note, rect, pen,
          previousIds: markersOfFrame($.props.review, frameId).map((marker) => marker.id)
        }
      }).emit(
        BatchScreenEvents.RequestedSaveMark({ frameId, note, rect, pen })
      ),
    DetailRequestedUpdateMark: (
      $,
      { reviewId, frameId, markerId, change }
    ) =>
      changeDraft($, {
        pendingRequest: { kind: "edit", frameId, markerId, change }
      }).emit(
        BatchScreenEvents.RequestedUpdateMark({
          reviewId,
          frameId,
          markerId,
          change
        })
      ),
    DetailRequestedDeleteMark: ($, { reviewId, frameId, markerId }) =>
      changeDraft($, {
        pendingRequest: { kind: "delete", frameId, markerId }
      }).emit(
        BatchScreenEvents.RequestedDeleteMark({
          reviewId,
          frameId,
          markerId
        })
      ),
    DetailRequestedAccept: ($, { frameId }) =>
      changeDraft($, {
        pendingRequest: { kind: "accept", frameId }
      }).emit(BatchScreenEvents.RequestedAccept({ frameId })),
    ResultRequestedAcceptRemaining: ($) =>
      $.emit(BatchScreenEvents.RequestedAcceptRemaining()),
    ResultRequestedFinish: ($) =>
      $.emit(BatchScreenEvents.RequestedFinish()),
    ResultSelectedFrame: ($, { frameId }) => {
      const state = deriveState($.props, $.model)
      if (!state.free) return $.model
      const visibleAtWidth = state.visible.some(
        (frame) => frame.id === frameId
      )
      const width: BatchWidth = visibleAtWidth ? $.model.width : "all"
      const visible = visibleFrames($.props.review, width)
      const selected = selectedFrame(visible, frameId)
      return $.evolve({
        width,
        selectedId: selected?.id ?? null,
        focusToken: $.model.focusToken + 1
      })
    },
    FrameOpenedReview: ($, { reviewId }) =>
      $.emit(BatchScreenEvents.RequestedOpenReview({ reviewId })),
    FrameRequestedBack: ($) =>
      $.emit(BatchScreenEvents.RequestedBack()),
    PanelSelectedTab: ($, { tab }) =>
      $.emit(BatchScreenEvents.SelectedTab({ tab })),
    PanelRequestedDecision: ($, { outcome, note, optionId }) =>
      $.emit(
        BatchScreenEvents.RequestedDecision({
          outcome,
          note,
          ...(optionId === undefined ? {} : { optionId })
        })
      ),
    PanelChangedDecisionNote: ($, { note }) =>
      $.emit(BatchScreenEvents.ChangedNote({ note })),
    PanelChangedComment: ($, { text }) =>
      $.emit(BatchScreenEvents.ChangedComment({ text })),
    PanelRequestedComment: ($, { text }) =>
      $.emit(BatchScreenEvents.RequestedComment({ text }))
  },
  subscriptions: ({ props }) => [
    HtmlSubscription.onDocument(
      "keydown",
      (payload) => {
        if (payload.defaultPrevented || payload.modal || payload.editable) {
          return undefined
        }
        const target = activeElement()
        const focus = classifyKeyFocus(selector => Boolean(target?.closest(selector)))
        if (!screenTakesKey(payload.key, focus) || !keyEventPasses({
          key: payload.key, ctrlKey: payload.ctrl, metaKey: payload.meta,
          altKey: payload.alt, repeat: payload.repeat
        })) return undefined
        if (payload.key === "ArrowRight") {
          return BatchScreenMessage.MovedSelection({ offset: 1 })
        }
        if (payload.key === "ArrowLeft") {
          return BatchScreenMessage.MovedSelection({ offset: -1 })
        }
        return undefined
      },
      { preventDefault: true }
    ),
    props.busy &&
      HtmlSubscription.onDocument(
        "keydown",
        (payload) => {
          if (payload.ctrl || payload.meta || payload.alt) return undefined
          if (payload.editable) return undefined
          const key = payload.key.toLowerCase()
          if (
            key === props.config.acceptKey.toLowerCase() ||
            key === props.config.editKey.toLowerCase()
          ) {
            return BatchScreenMessage.BlockedKey()
          }
          return undefined
        },
        { capture: true, preventDefault: true }
      )
  ],
  view: (h, model) => {
    const props = h.props
    const state = deriveState(props, model)
    const batchResult = state.waiting
      ? BatchResult(h, {
          review: props.review,
          ...(state.selected === undefined
            ? {}
            : { selectedId: state.selected.id }),
          selectionDisabled: !state.free,
          blocked: props.blocked || state.draftLocked,
          busy: props.busy,
          progressLabel: props.text.progressLabel,
          labels: props.labels.result,
          formatRemaining: () => props.text.remainingLabel,
          formatReviewed: () => props.text.reviewedLabel,
          formatWidth: (width) =>
            lookupWidthLabel(props.text.widthLabels, width) ?? "",
          formatFrameLabel: (page, width) =>
            lookupKeyLabel(
              props.text.frameLabels,
              frameLabelKey(page, width)
            ) ?? "",
          formatZoomLabel: (label) =>
            lookupKeyLabel(props.text.zoomLabels, label) ?? "",
          formatReturnLabel: (page, width) =>
            lookupKeyLabel(
              props.text.returnLabels,
              frameLabelKey(page, width)
            ) ?? "",
          onEmit: {
            RequestedAcceptRemaining: () =>
              BatchScreenMessage.ResultRequestedAcceptRemaining(),
            RequestedFinish: () =>
              BatchScreenMessage.ResultRequestedFinish(),
            SelectedFrame: ({ frame }) =>
              BatchScreenMessage.ResultSelectedFrame({ frameId: frame.id })
          }
        })
      : undefined
    const side = props.sidePanel
    const sidePanel = ReviewSidePanel(h, {
      review: props.review,
      labels: side.labels,
      initialTab: side.initialTab,
      ...(side.decision === undefined ? {} : { decision: side.decision }),
      ...(side.decisionSummary === undefined
        ? {}
        : { decisionSummary: side.decisionSummary }),
      ...(side.decisionSending === undefined
        ? {}
        : { decisionSending: side.decisionSending }),
      ...(side.decisionBlocked === undefined
        ? {}
        : { decisionBlocked: side.decisionBlocked }),
      comments: side.comments,
      commentText: side.commentText,
      ...(side.commentSending === undefined
        ? {}
        : { commentSending: side.commentSending }),
      rounds: side.rounds,
      facts: side.facts,
      ...(side.popup === undefined ? {} : { popup: side.popup }),
      formatComments: () => side.commentsTab,
      formatRounds: () => side.roundsTab,
      ...(batchResult === undefined ? {} : { decisionSlot: batchResult }),
      onEmit: {
        SelectedTab: ({ tab }) =>
          BatchScreenMessage.PanelSelectedTab({ tab }),
        RequestedDecision: ({ outcome, note, optionId }) =>
          BatchScreenMessage.PanelRequestedDecision({
            outcome,
            note,
            ...(optionId === undefined ? {} : { optionId })
          }),
        ChangedNote: ({ note }) =>
          BatchScreenMessage.PanelChangedDecisionNote({ note }),
        ChangedComment: ({ text }) =>
          BatchScreenMessage.PanelChangedComment({ text }),
        RequestedComment: ({ text }) =>
          BatchScreenMessage.PanelRequestedComment({ text })
      }
    })
    const layout = BatchViewerLayout(h, {
      props: {
        review: props.review,
        wide: props.frame.wide,
        width: model.width,
        ...(state.selected === undefined
          ? {}
          : { selectedId: state.selected.id }),
        free: state.free,
        busy: props.busy,
        pending: props.busy || model.pendingRequest !== null,
        mark: model.mark,
        edit: model.edit,
        note: model.note,
        acceptKey: props.config.acceptKey,
        editKey: props.config.editKey,
        cancelKey: props.config.cancelKey,
        focusToken: model.focusToken,
        labels: {
          toolbar: props.labels.toolbar,
          grid: props.labels.grid,
          detail: props.labels.detail
        },
        text: props.text
      },
      onEmit: {
        RequestedWidth: ({ width }) =>
          BatchScreenMessage.ToolbarRequestedWidth({ width }),
        SelectedFrame: ({ frameId }) =>
          BatchScreenMessage.GridSelectedFrame({ frameId }),
        ChangedMark: ({ mark }) =>
          BatchScreenMessage.DetailChangedMark({ mark }),
        ChangedEdit: ({ edit }) =>
          BatchScreenMessage.DetailChangedEdit({ edit }),
        ChangedNote: ({ note }) =>
          BatchScreenMessage.DetailChangedNote({ note }),
        RequestedFocusDetail: () =>
          BatchScreenMessage.DetailRequestedFocusDetail(),
        RequestedAdvance: ({ frameId }) =>
          BatchScreenMessage.DetailRequestedAdvance({ frameId }),
        RequestedSaveNote: ({ frameId, note }) =>
          BatchScreenMessage.DetailRequestedSaveNote({ frameId, note }),
        RequestedSaveMark: ({ frameId, note, rect, pen }) =>
          BatchScreenMessage.DetailRequestedSaveMark({
            frameId,
            note,
            rect,
            pen
          }),
        RequestedUpdateMark: ({ reviewId, frameId, markerId, change }) =>
          BatchScreenMessage.DetailRequestedUpdateMark({
            reviewId,
            frameId,
            markerId,
            change
          }),
        RequestedDeleteMark: ({ reviewId, frameId, markerId }) =>
          BatchScreenMessage.DetailRequestedDeleteMark({
            reviewId,
            frameId,
            markerId
          }),
        RequestedAccept: ({ frameId }) =>
          BatchScreenMessage.DetailRequestedAccept({ frameId })
      }
    })
    return ReviewFrame<BatchScreenMessage, View.Requirements<typeof sidePanel | typeof layout>>(h, {
      review: props.review,
      reviews: props.frame.reviews,
      wide: props.frame.wide,
      layout: props.frame.layout,
      labels: props.frame.labels,
      formatPosition: (position) =>
        props.frame.positionLabels[position - 1] ?? "",
      formatWaiting: () => props.frame.waitingLabel,
      focusReady: props.frame.focusReady,
      ownScroll: true,
      ...(props.frame.popup === undefined
        ? {}
        : { popup: props.frame.popup }),
      ...(props.frame.hasLowerPanel
        ? { lowerPanel: h.slots.lowerPanel }
        : {}),
      onEmit: {
        RequestedOpenReview: ({ reviewId }) =>
          BatchScreenMessage.FrameOpenedReview({ reviewId }),
        RequestedBack: () => BatchScreenMessage.FrameRequestedBack()
      },
      children: layout,
      panel: sidePanel
    })
  }
})

const resolveText = <Msg>(
  options: BatchScreenOptions<Msg>
): BatchScreenText => {
  const review = options.review
  const widthLabels: WidthLabel[] = batchWidths(review).map((width) => ({
    width,
    label: options.formatWidth(width)
  }))
  const frameLabels: KeyLabel[] = []
  const selectLabels: KeyLabel[] = []
  const zoomLabels: KeyLabel[] = []
  const returnLabels: KeyLabel[] = []
  const frameLabelById: Array<{ readonly id: string; readonly label: string }> =
    []
  for (const frame of review.frames) {
    const frameLabel = options.formatFrameLabel(frame.page, frame.shot.width)
    const key = frameLabelKey(frame.page, frame.shot.width)
    frameLabels.push({ key, label: frameLabel })
    selectLabels.push({
      key,
      label: options.formatSelectLabel(frame.page, frame.shot.width)
    })
    returnLabels.push({
      key,
      label: options.formatReturnLabel(frame.page, frame.shot.width)
    })
    frameLabelById.push({ id: frame.id, label: frameLabel })
    if (!zoomLabels.some((entry) => entry.key === frameLabel)) {
      zoomLabels.push({
        key: frameLabel,
        label: options.formatZoomLabel(frameLabel)
      })
    }
  }
  const markTargets: KeyLabel[] = []
  const markTexts: KeyLabel[] = []
  const markEdits: KeyLabel[] = []
  const markDeletes: KeyLabel[] = []
  for (const marker of review.markers) {
    const numberKey = String(marker.n)
    if (!markTexts.some((entry) => entry.key === numberKey)) {
      markTexts.push({ key: numberKey, label: options.formatMarkText(marker.n) })
    }
    if (!markEdits.some((entry) => entry.key === numberKey)) {
      markEdits.push({
        key: numberKey,
        label: options.formatMarkEditLabel(marker.n)
      })
    }
    if (!markDeletes.some((entry) => entry.key === numberKey)) {
      markDeletes.push({
        key: numberKey,
        label: options.formatMarkDeleteLabel(marker.n)
      })
    }
    const frameEntry = frameLabelById.find(
      (entry) => entry.id === marker.frameId
    )
    if (frameEntry !== undefined) {
      const targetKey = markerTargetKey(marker.n, frameEntry.label)
      if (!markTargets.some((entry) => entry.key === targetKey)) {
        markTargets.push({
          key: targetKey,
          label: options.formatMarkTarget(marker.n, frameEntry.label)
        })
      }
    }
  }
  const userMarkCounts: number[] = [0]
  for (const frame of review.frames) {
    const count = markersOfFrame(review, frame.id).filter(
      (marker) => marker.author === "user"
    ).length
    if (!userMarkCounts.includes(count)) userMarkCounts.push(count)
  }
  const clearBoth: CountLabel[] = userMarkCounts.map((count) => ({
    count,
    label: options.formatClearBoth(count)
  }))
  const clearMarks: CountLabel[] = userMarkCounts.map((count) => ({
    count,
    label: options.formatClearMarks(count)
  }))
  return {
    progressLabel: options.progressLabel,
    widthLabels,
    frameLabels,
    selectLabels,
    zoomLabels,
    returnLabels,
    markTargets,
    markTexts,
    markEdits,
    markDeletes,
    clearBoth,
    clearMarks,
    remainingLabel: options.formatRemaining(batchProgress(review).open),
    reviewedLabel: options.formatReviewed(decidedFrames(review).length)
  }
}

const buildShellProps = <Msg>(
  options: BatchScreenOptions<Msg>
): BatchScreenShellProps => {
  const side = options.sidePanel
  const totalWaiting = options.frame.reviews.filter(
    (entry) => entry.status === "waiting-user"
  ).length
  const positionLabels: string[] = []
  for (let index = 1; index <= totalWaiting; index += 1) {
    positionLabels.push(options.frame.formatPosition(index, totalWaiting))
  }
  return {
    review: options.review,
    frame: {
      reviews: [...options.frame.reviews],
      wide: options.frame.wide,
      layout: options.frame.layout,
      labels: options.frame.labels,
      positionLabels,
      waitingLabel: options.frame.formatWaiting(totalWaiting),
      focusReady: options.frame.focusReady !== false,
      ...(options.frame.popup === undefined
        ? {}
        : { popup: options.frame.popup }),
      hasLowerPanel: options.frame.lowerPanel !== undefined
    },
    sidePanel: {
      labels: side.labels,
      initialTab: side.initialTab,
      ...(side.decision === undefined ? {} : { decision: side.decision }),
      ...(side.decisionSummary === undefined
        ? {}
        : { decisionSummary: side.decisionSummary }),
      ...(side.decisionSending === undefined
        ? {}
        : { decisionSending: side.decisionSending }),
      ...(side.decisionBlocked === undefined
        ? {}
        : { decisionBlocked: side.decisionBlocked }),
      comments: [...side.comments],
      commentText: side.commentText,
      ...(side.commentSending === undefined
        ? {}
        : { commentSending: side.commentSending }),
      rounds: [...side.rounds],
      facts: side.facts,
      ...(side.popup === undefined ? {} : { popup: side.popup }),
      commentsTab: side.formatComments(side.comments.length),
      roundsTab: side.formatRounds(side.rounds.length)
    },
    labels: options.labels,
    config: options.config,
    text: resolveText(options),
    busy: options.busy === true,
    blocked: options.blocked === true
  }
}

/**
 * The options of the batch screen. `review` is the displayed batch review;
 * `frame` and `sidePanel` are the caller's prepared options of the shared
 * review frame and side panel, without their review, slots and event handler.
 * The caller supplies every localized label, the configuration, the
 * formatters and the optional typed event handler; the screen holds no
 * translations and performs no write.
 */
export interface BatchScreenOptions<Msg> {
  readonly review: BatchReview
  readonly frame: Omit<
    ReviewFrameOptions<never>,
    "children" | "panel" | "review" | "ownScroll" | "onEmit"
  >
  readonly sidePanel: Omit<
    ReviewSidePanelOptions<never>,
    "review" | "decisionSlot" | "onEmit"
  >
  readonly labels: BatchScreenLabels
  readonly config: BatchScreenConfig
  readonly progressLabel: string
  readonly formatWidth: (width: number) => string
  readonly formatFrameLabel: (page: string, width: number) => string
  readonly formatSelectLabel: (page: string, width: number) => string
  readonly formatMarkTarget: (n: number, label: string) => string
  readonly formatMarkText: (n: number) => string
  readonly formatMarkEditLabel: (n: number) => string
  readonly formatMarkDeleteLabel: (n: number) => string
  readonly formatClearBoth: (count: number) => string
  readonly formatClearMarks: (count: number) => string
  readonly formatRemaining: (open: number) => string
  readonly formatReviewed: (count: number) => string
  readonly formatZoomLabel: (label: string) => string
  readonly formatReturnLabel: (page: string, width: number) => string
  readonly busy?: boolean | undefined
  readonly blocked?: boolean | undefined
  readonly onEmit?:
    | View.Child.Options<
        BatchScreenShellProps,
        BatchScreenEvents,
        NoInfer<Msg>
      >["onEmit"]
    | undefined
}

/**
 * The batch review screen: the shared review frame and side panel around the
 * batch toolbar, frame grid, frame detail and the decision summary in the
 * panel's decision slot. The screen owns the width filter, the pinned
 * selection, the controlled drafts of the detail, the pending request
 * reconciliation, the detail focus and the keyboard handling. The parent owns
 * the review snapshot, every write, the notifications and the selection of
 * the side panel tab.
 */
export function createBatchScreen(activeElement: () => Element | null) {
  const BatchScreenShell = createBatchShell(activeElement)
  return function BatchScreen<Msg, R = never>(
    h: Html.H<Msg>,
    options: BatchScreenOptions<Msg>
  ): View.Child<Msg, R> {
    return BatchScreenShell(h, {
      props: buildShellProps(options),
      ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit }),
      ...(options.frame.lowerPanel === undefined
        ? {}
        : { slots: { lowerPanel: options.frame.lowerPanel } })
    })
  }
}
