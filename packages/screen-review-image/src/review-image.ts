import { Effect, Schema, Stream } from "effect"
import { Command, Component, Mount, UiSchema, type View } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { Marker, MarkColor, MarkShape, NormalizedCoordinate } from "@easter-review-desk/domain-schemas/mark"
import {
  BeforeAfter,
  ReferenceVsOurs,
  Single,
  SpecVsResult
} from "@easter-review-desk/domain-schemas/review"
import { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { saveImageMark } from "@easter-review-desk/review-state/components/review/image/image-mark-request"
import {
  deleteReviewMark,
  editReviewMark
} from "@easter-review-desk/review-state/components/review/image/review-mark-api"
import type { ImageSize } from "@easter-review-desk/review-state/image-toolbar-model"
import {
  availableWidths,
  draftAfterDrag,
  formScrollShift,
  frameUncoverShift,
  markersFor,
  shotAt,
  startWidth,
  viewShowsMarks
} from "@easter-review-desk/review-state/lib/image-view"
import type { ImageReview, ImageView } from "@easter-review-desk/review-state/lib/image-view"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { markControls } from "@easter-review-desk/review-state/lib/mark-view"
import { Card, CardContent, CardHeader, CardTitle } from "@easter-review-desk/ui-card/card"
import { ImageToolbar } from "@easter-review-desk/ui-image-toolbar/image-toolbar"
import {
  ImageToolbarLabels,
  ImageToolbarPopup,
  ImageToolbarViews
} from "@easter-review-desk/ui-image-toolbar/image-toolbar"
import {
  ImageViews,
  ImageViewsComparison,
  ImageViewsLabels,
  ImageViewsMarkDraft
} from "@easter-review-desk/ui-image-views/image-views"
import { ImageWarnings, ImageWarningsLabels } from "@easter-review-desk/ui-image-warnings/image-warnings"
import { MarkColorNames } from "@easter-review-desk/ui-mark-color-picker/mark-color-picker"
import { MarkShapeNames } from "@easter-review-desk/ui-mark-shape-picker/mark-shape-picker"
import { PictureMarkForm } from "@easter-review-desk/ui-picture-mark-form/picture-mark-form"
import { PictureMarkList, PictureMarkListLabels } from "@easter-review-desk/ui-picture-mark-list/picture-mark-list"
import { ReviewFrame, ReviewFrameEvents } from "@easter-review-desk/ui-review-frame/review-frame"
import type { ReviewFrameOptions } from "@easter-review-desk/ui-review-frame/review-frame"
import { ReviewSidePanel, ReviewSidePanelEvents } from "@easter-review-desk/ui-review-side-panel/review-side-panel"
import type { ReviewSidePanelOptions } from "@easter-review-desk/ui-review-side-panel/review-side-panel"

const DRAFT_KEY = "image-draft"
const FORM_KEY = "image-draft-form"
const VIEWER_TEST_ID = "image-viewer"
const TOOLBAR_KEY = "image-toolbar"
const MARK_LIST_KEY = "picture-mark-list"
const VIEWPORT_SELECTOR = "[data-slot=scroll-area-viewport]"
const DRAFT_FRAME_SELECTOR = "[data-mark-draft]"
const PICTURES_SELECTOR = '[data-testid="image-views"]'
const DRAW_TOGGLE_SELECTOR = "[data-image-draw-toggle]"

const CLASSES = {
  root: "review-desk-review-image-viewer",
  draftCard: "review-desk-review-image-draft-card"
} as const

const ImageViewSchema = Schema.Literals([
  "side",
  "stack",
  "slider",
  "fade",
  "difference"
])

const ImageSizeSchema = Schema.Union([Schema.Literal("fit"), Schema.Number])

const SideIdSchema = Schema.Literals(["a", "b"])

const MarkerRectSchema = Schema.Struct({
  x: NormalizedCoordinate,
  y: NormalizedCoordinate,
  w: NormalizedCoordinate,
  h: NormalizedCoordinate
})

const MarkChangeSchema = Schema.Struct({
  note: Schema.String,
  color: Schema.optional(MarkColor),
  shape: Schema.optional(MarkShape)
})

const ImageReviewSchema = Schema.Union([
  BeforeAfter,
  SpecVsResult,
  ReferenceVsOurs,
  Single
])

/** The translator receives only the values required by the requested key. */
export type ReviewImageTranslate = (...args:
  | [key: "editors.fit" | "editors.image.fitHint" | "editors.image.originalHint" | "editors.image.doubleHint"]
  | [key: "editors.pixels" | "editors.image.widthHint", values: { readonly width: number }]
  | [key: "editors.image.zoomHint", values: { readonly zoom: number }]
  | [key: "editors.image.compare", values: { readonly first: string; readonly second: string }]
  | [key: "editors.image.draft", values: { readonly label: string; readonly width: number }]
  | [key: "editors.image.measured", values: { readonly label: string; readonly width: number; readonly measured: number }]
  | [key: "editors.mark.target", values: { readonly n: number; readonly label: string }]
  | [key: "editors.mark.text" | "editors.mark.editLabel" | "editors.mark.deleteLabel", values: { readonly n: number }]
) => string

export type ReviewImageTranslationKey = Parameters<ReviewImageTranslate>[0]
export type ReviewImageTranslateValues = NonNullable<Parameters<ReviewImageTranslate>[1]>

/**
 * Tells whether a value can serve as the screen translator. Any function is
 * accepted; null, undefined, primitives, objects and arrays are rejected.
 */
export const isReviewImageTranslate = (
  value: unknown
): value is ReviewImageTranslate => typeof value === "function"

const translateNothing: ReviewImageTranslate = () => ""

/**
 * The localized labels of the mark draft form: the note field label, the
 * save and cancel button labels, the picker group labels and the color and
 * shape names.
 */
export const ReviewImageFormLabels = Schema.Struct({
  note: Schema.String,
  save: Schema.String,
  cancel: Schema.String,
  color: Schema.String,
  shape: Schema.String,
  colorNames: MarkColorNames,
  shapeNames: MarkShapeNames
})
export type ReviewImageFormLabels = typeof ReviewImageFormLabels.Type

/**
 * Every static localized text the image viewer controls need. Dynamic texts
 * with interpolated widths, mark numbers or side labels come from the
 * supplied translator.
 */
export const ReviewImageLabels = Schema.Struct({
  toolbar: ImageToolbarLabels,
  views: ImageToolbarViews,
  imageViews: ImageViewsLabels,
  warnings: ImageWarningsLabels,
  form: ReviewImageFormLabels,
  list: PictureMarkListLabels
})
export type ReviewImageLabels = typeof ReviewImageLabels.Type

/**
 * The configuration of the image viewer supplied by the caller: the initial
 * view layout and zoom, the offered zoom choices, the initial fade amount,
 * the comparison slider settings, the note edit cancel key and the media
 * query that selects the mobile toolbar.
 */
export const ReviewImageConfig = Schema.Struct({
  layout: ImageViewSchema,
  zoom: ImageSizeSchema,
  zooms: Schema.Array(ImageSizeSchema),
  opacityPct: Schema.Number,
  comparison: ImageViewsComparison,
  cancelKey: Schema.String,
  mobileQuery: Schema.String,
  popup: Schema.optional(ImageToolbarPopup)
})
export type ReviewImageConfig = typeof ReviewImageConfig.Type

/**
 * The image screen's own events: a mark save, edit or delete request failed
 * and the caller reports the failure, as the web application's toast does;
 * and the logical state of the actually active mark draft changed, so the
 * caller guards navigation and decisions against an open draft.
 */
export const ReviewImageEvents = UiSchema.TaggedEnum({
  FailedImageMark: {
    operation: Schema.Literals([
      "imageMarkFailed",
      "markFailed",
      "deleteFailed"
    ]),
    error: Schema.Unknown
  },
  ReportedDraft: { active: Schema.Boolean }
})
export type ReviewImageEvents = typeof ReviewImageEvents.Type

/**
 * Every event the screen forwards: the frame navigation, every side-panel
 * operation, the screen's own mark failure reports and the reported active
 * draft state.
 */
export type ReviewImageScreenEvents =
  | ReviewFrameEvents
  | ReviewSidePanelEvents
  | ReviewImageEvents

type EventTag<Event> = Event extends { readonly _tag: infer Tag extends string }
  ? Tag
  : never

/**
 * The screen event handler: either one callback for every event or one
 * handler per event tag. Both return the caller's message or `undefined` to
 * ignore the event.
 */
export type ReviewImageScreenEmit<Msg> =
  | ((event: ReviewImageScreenEvents) => NoInfer<Msg> | undefined)
  | {
      readonly [K in EventTag<ReviewImageScreenEvents>]?: (
        event: Extract<ReviewImageScreenEvents, { readonly _tag: K }>
      ) => NoInfer<Msg> | undefined
    }

/**
 * The options of the image screen. The caller supplies the displayed image
 * review, the prepared frame and side-panel options without their slots or
 * events, the static labels, the viewer configuration, the translator and
 * the optional event handler.
 */
export interface ReviewImageScreenOptions<Msg, R = never> {
  readonly review: ImageReview
  readonly frame: Omit<
    ReviewFrameOptions<never, R>,
    "children" | "panel" | "review" | "onEmit"
  >
  readonly sidePanel: Omit<
    ReviewSidePanelOptions<never, R>,
    "review" | "decisionSlot" | "onEmit"
  >
  readonly labels: ReviewImageLabels
  readonly config: ReviewImageConfig
  readonly translate: ReviewImageTranslate
  readonly onEmit?: ReviewImageScreenEmit<Msg> | undefined
}

const emitScreen = <Msg>(
  onEmit: ReviewImageScreenEmit<Msg> | undefined,
  event: ReviewImageScreenEvents
): Msg | undefined => {
  if (onEmit === undefined) return undefined
  if (typeof onEmit === "function") return onEmit(event)
  switch (event._tag) {
    case "RequestedOpenReview":
      return onEmit.RequestedOpenReview?.(event)
    case "RequestedBack":
      return onEmit.RequestedBack?.(event)
    case "SelectedTab":
      return onEmit.SelectedTab?.(event)
    case "RequestedDecision":
      return onEmit.RequestedDecision?.(event)
    case "ChangedNote":
      return onEmit.ChangedNote?.(event)
    case "ChangedComment":
      return onEmit.ChangedComment?.(event)
    case "RequestedComment":
      return onEmit.RequestedComment?.(event)
    case "FailedImageMark":
      return onEmit.FailedImageMark?.(event)
    case "ReportedDraft":
      return onEmit.ReportedDraft?.(event)
  }
}

const stripPartTags = (text: string): string => text.replace(/<\/?part>/gu, "")

const ImageViewerProps = Schema.Struct({
  review: ImageReviewSchema,
  config: ReviewImageConfig,
  labels: ReviewImageLabels,
  translate: Schema.Unknown
})
type ImageViewerProps = typeof ImageViewerProps.Type

const ImageViewerModel = Schema.Struct({
  width: Schema.Number,
  view: ImageViewSchema,
  size: ImageSizeSchema,
  mobile: Schema.Boolean,
  visible: Schema.Boolean,
  drawing: Schema.Boolean,
  saving: Schema.Boolean,
  selectedId: Schema.NullOr(Schema.String),
  draft: Schema.NullOr(ImageViewsMarkDraft),
  draftActive: Schema.Boolean,
  focusRequest: Schema.Number,
  markers: Schema.Array(Marker),
  draftVersion: Schema.Number,
  pendingVersion: Schema.NullOr(Schema.Number),
  refreshVersion: Schema.Number,
  seen: Schema.Array(Schema.Tuple([Schema.String, Schema.Number])),
  retained: Schema.Array(Marker)
})
type ImageViewerModel = typeof ImageViewerModel.Type

const ImageViewerMessage = UiSchema.TaggedEnum({
  RefreshingMarkers: {},
  ChangedMobile: { mobile: Schema.Boolean },
  ChangedWidth: { width: Schema.Number },
  ChangedView: { view: ImageViewSchema },
  ChangedSize: { size: ImageSizeSchema },
  ChangedMarksVisible: { visible: Schema.Boolean },
  ChangedDrawing: { drawing: Schema.Boolean },
  SelectedMark: { id: Schema.String },
  FinishedDrag: { sideId: SideIdSchema, rect: Schema.NullOr(MarkerRectSchema) },
  ChangedDraftNote: { note: Schema.String },
  ChangedDraftColor: { color: MarkColor },
  ChangedDraftShape: { shape: MarkShape },
  RequestedDraftSave: {},
  RequestedDraftCancel: {},
  CancelledDrawing: {},
  SavedImageMark: {
    marker: Marker,
    version: Schema.Number,
    startedAt: Schema.Number
  },
  SaveMarkFailed: { error: Schema.Unknown, version: Schema.Number },
  RequestedDeleteMark: {
    reviewId: Schema.String,
    markerId: Schema.String
  },
  DeletedImageMark: { markerId: Schema.String },
  DeleteMarkFailed: { error: Schema.Unknown },
  RequestedSaveEditedMark: {
    reviewId: Schema.String,
    markerId: Schema.String,
    change: MarkChangeSchema
  },
  EditedImageMark: {},
  EditMarkFailed: { error: Schema.Unknown }
})
type ImageViewerMessage = typeof ImageViewerMessage.Type

const SaveImageMark = Command.make(
  "ReviewImageSaveMark",
  {
    args: {
      reviewId: Schema.String,
      request: SaveMarkRequest,
      version: Schema.Number,
      startedAt: Schema.Number
    }
  },
  ({ reviewId, request, version, startedAt }) =>
    Effect.tryPromise({
      try: () => saveImageMark(reviewId, request),
      catch: (error: unknown) => error
    }).pipe(
      Effect.match({
        onSuccess: (marker) =>
          ImageViewerMessage.SavedImageMark({ marker, version, startedAt }),
        onFailure: (error) =>
          ImageViewerMessage.SaveMarkFailed({ error, version })
      })
    )
)

const DeleteImageMark = Command.make(
  "ReviewImageDeleteMark",
  { args: { reviewId: Schema.String, markerId: Schema.String } },
  ({ reviewId, markerId }) =>
    Effect.tryPromise({
      try: () => deleteReviewMark(reviewId, markerId),
      catch: (error: unknown) => error
    }).pipe(
      Effect.match({
        onSuccess: () => ImageViewerMessage.DeletedImageMark({ markerId }),
        onFailure: (error) => ImageViewerMessage.DeleteMarkFailed({ error })
      })
    )
)

const EditImageMark = Command.make(
  "ReviewImageEditMark",
  {
    args: {
      reviewId: Schema.String,
      markerId: Schema.String,
      change: MarkChangeSchema
    }
  },
  ({ reviewId, markerId, change }) =>
    Effect.tryPromise({
      try: () => editReviewMark(reviewId, markerId, change),
      catch: (error: unknown) => error
    }).pipe(
      Effect.match({
        onSuccess: () => ImageViewerMessage.EditedImageMark(),
        onFailure: (error) => ImageViewerMessage.EditMarkFailed({ error })
      })
    )
)

const initialView = (review: ImageReview, layout: ImageView): ImageView =>
  review.sides.length === 1 && !viewShowsMarks(layout) ? "side" : layout

const controlsOf = (
  props: ImageViewerProps,
  model: ImageViewerModel
) =>
  markControls({
    showable: viewShowsMarks(model.view),
    markable: props.review.status === "waiting-user",
    visible: model.visible,
    drawing: model.drawing
  })

const bumpDraft = (model: ImageViewerModel): ImageViewerModel => ({
  ...model,
  draftVersion: model.draftVersion + 1,
  pendingVersion: null,
  saving: false
})

const clearDraft = (model: ImageViewerModel): ImageViewerModel => ({
  ...bumpDraft(model),
  draft: null
})

const toggleDrawingState = (
  model: ImageViewerModel,
  drawing: boolean
): ImageViewerModel => ({
  ...clearDraft(model),
  drawing
})

const endDrawing = (model: ImageViewerModel): ImageViewerModel => ({
  ...toggleDrawingState(model, false),
  focusRequest: model.focusRequest + 1
})

const activeDraft = (
  props: ImageViewerProps,
  model: ImageViewerModel
): boolean => {
  const controls = controlsOf(props, model)
  return controls.canDraw && model.drawing && model.draft !== null
}

const withDraftReport = (
  props: ImageViewerProps,
  model: ImageViewerModel,
  next: ImageViewerModel
): {
  readonly model: ImageViewerModel
  readonly event: ReturnType<typeof ReviewImageEvents.ReportedDraft> | undefined
} => {
  const active = activeDraft(props, next)
  if (active === model.draftActive) return { model: next, event: undefined }
  return {
    model: { ...next, draftActive: active },
    event: ReviewImageEvents.ReportedDraft({ active })
  }
}

// Keeps the pictures still when the draft form opens or closes above them,
// then slides them down so the frame being drawn stays below the form.
const keepViewStill = (card: HTMLElement): (() => void) => {
  const above = card.previousElementSibling
  const below = card.nextElementSibling
  if (above === null || below === null) return () => {}
  let view = card.closest<HTMLElement>(VIEWPORT_SELECTOR)
  while (view !== null && view.scrollHeight <= view.clientHeight) {
    view = view.parentElement?.closest<HTMLElement>(VIEWPORT_SELECTOR) ?? null
  }
  if (view === null) return () => {}
  const scroller = view
  const shift = () =>
    formScrollShift({
      aboveBottom: above.getBoundingClientRect().bottom,
      viewTop: scroller.getBoundingClientRect().top,
      formTop: card.getBoundingClientRect().top,
      belowTop: below.getBoundingClientRect().top
    })
  const uncover = () => {
    const frame =
      card.parentElement?.querySelector(DRAFT_FRAME_SELECTOR) ?? null
    if (frame !== null) {
      scroller.scrollTop -= frameUncoverShift({
        frameTop: frame.getBoundingClientRect().top,
        formBottom: card.getBoundingClientRect().bottom
      })
    }
  }
  scroller.scrollTop += shift()
  uncover()
  const resized = new ResizeObserver(uncover)
  resized.observe(card)
  const pictures = card.parentElement?.querySelector(PICTURES_SELECTOR) ?? null
  if (pictures !== null) resized.observe(pictures)
  return () => {
    resized.disconnect()
    scroller.scrollTop -= shift()
  }
}

const KeepViewStill = Mount.make(
  "KeepViewStill",
  {},
  (card: HTMLElement) =>
    Effect.acquireRelease(
      Effect.sync(() => keepViewStill(card)),
      (release) => Effect.sync(release)
    ).pipe(Effect.andThen(Effect.never))
)

const RestoreDrawFocus = Mount.make(
  "RestoreDrawFocus",
  { args: { request: Schema.Number } },
  (viewer: HTMLElement, initial, changes) =>
    Stream.runForEach(changes, ({ request }) =>
      request > initial.request
        ? Effect.sync(() => {
            const toggle = viewer.querySelector(DRAW_TOGGLE_SELECTOR)
            if (toggle instanceof HTMLElement) {
              toggle.focus({ preventScroll: true })
            }
          })
        : Effect.void
    ).pipe(Effect.as(Component.noop))
)

const acknowledgeSaved = (
  model: ImageViewerModel,
  marker: Marker,
  startedAt: number
): ImageViewerModel => {
  const seenVersion = new Map(model.seen).get(marker.id) ?? 0
  if (seenVersion > startedAt) return model
  const retained = new Map<string, Marker>()
  for (const entry of model.retained) retained.set(entry.id, entry)
  retained.set(marker.id, marker)
  const markers = model.markers.some((entry) => entry.id === marker.id)
    ? model.markers
    : [...model.markers, marker]
  return { ...model, markers, retained: [...retained.values()] }
}

const ReviewImageViewer = Html.component({
  name: "ReviewImageViewer",
  props: ImageViewerProps,
  model: ImageViewerModel,
  message: ImageViewerMessage,
  events: ReviewImageEvents,
  restore: false
}).make({
  init: ($) => ({
    width: startWidth($.props.review),
    view: initialView($.props.review, $.props.config.layout),
    size: $.props.config.zoom,
    mobile: false,
    visible: true,
    drawing: false,
    saving: false,
    selectedId: null,
    draft: null,
    draftActive: false,
    focusRequest: 0,
    markers: [...$.props.review.markers],
    draftVersion: 0,
    pendingVersion: null,
    refreshVersion: 0,
    seen: [],
    retained: []
  }),
  onPropsChange: (props, previous) =>
    props.review.markers === previous.review.markers &&
    props.review.status === previous.review.status
      ? undefined
      : ImageViewerMessage.RefreshingMarkers(),
  update: {
    RefreshingMarkers: ($) => {
      const version = $.model.refreshVersion + 1
      const seen = new Map($.model.seen)
      const retained = new Map<string, Marker>()
      for (const entry of $.model.retained) retained.set(entry.id, entry)
      for (const marker of $.props.review.markers) {
        seen.set(marker.id, version)
        retained.delete(marker.id)
      }
      const kept = [...retained.values()]
      const reported = withDraftReport($.props, $.model, {
        ...$.model,
        refreshVersion: version,
        seen: [...seen.entries()],
        retained: kept,
        markers:
          kept.length > 0
            ? [...$.props.review.markers, ...kept]
            : [...$.props.review.markers]
      })
      return reported.event === undefined
        ? reported.model
        : $.set(reported.model).emit(reported.event)
    },
    ChangedMobile: ($, { mobile }) =>
      mobile === $.model.mobile ? $.model : $.evolve({ mobile }),
    ChangedWidth: ($, { width }) =>
      width === $.model.width
        ? $.model
        : $.evolve({ width, selectedId: null }),
    ChangedView: ($, { view }) => {
      if (view === $.model.view) return $.model
      const reported = withDraftReport($.props, $.model, {
        ...toggleDrawingState($.model, false),
        view
      })
      return reported.event === undefined
        ? reported.model
        : $.set(reported.model).emit(reported.event)
    },
    ChangedSize: ($, { size }) =>
      size === $.model.size ? $.model : $.evolve({ size }),
    ChangedMarksVisible: ($, { visible }) => {
      const controls = controlsOf($.props, $.model)
      return !controls.canToggleVisible || visible === $.model.visible
        ? $.model
        : $.evolve({ visible })
    },
    ChangedDrawing: ($, { drawing }) => {
      const controls = controlsOf($.props, $.model)
      if (!controls.canDraw || drawing === $.model.drawing) return $.model
      const reported = withDraftReport(
        $.props,
        $.model,
        toggleDrawingState($.model, drawing)
      )
      return reported.event === undefined
        ? reported.model
        : $.set(reported.model).emit(reported.event)
    },
    SelectedMark: ($, { id }) =>
      id === $.model.selectedId ? $.model : $.evolve({ selectedId: id }),
    FinishedDrag: ($, { sideId, rect }) => {
      if (rect === null) return $.model
      const bumped = bumpDraft($.model)
      const current = $.model.draft
      const next = draftAfterDrag(current, rect)
      const draft = {
        ...next,
        color: current?.color ?? defaultMarkColor,
        shape: current?.shape ?? "rect",
        sideId
      }
      const reported = withDraftReport($.props, $.model, { ...bumped, draft })
      return reported.event === undefined
        ? reported.model
        : $.set(reported.model).emit(reported.event)
    },
    ChangedDraftNote: ($, { note }) =>
      $.model.pendingVersion !== null || $.model.draft === null
        ? $.model
        : $.model.draft.note === note
          ? $.model
          : $.evolve({ draft: { ...$.model.draft, note } }),
    ChangedDraftColor: ($, { color }) =>
      $.model.pendingVersion !== null || $.model.draft === null
        ? $.model
        : $.model.draft.color === color
          ? $.model
          : $.evolve({ draft: { ...$.model.draft, color } }),
    ChangedDraftShape: ($, { shape }) =>
      $.model.pendingVersion !== null || $.model.draft === null
        ? $.model
        : $.model.draft.shape === shape
          ? $.model
          : $.evolve({ draft: { ...$.model.draft, shape } }),
    RequestedDraftSave: ($) => {
      const controls = controlsOf($.props, $.model)
      const draft = $.model.draft
      if (
        !controls.canDraw ||
        !$.model.drawing ||
        draft === null ||
        draft.note.trim() === ""
      ) {
        return $.model
      }
      const version = $.model.draftVersion
      if ($.model.pendingVersion === version) return $.model
      const request: SaveMarkRequest = {
        kind: $.props.review.kind,
        author: "user",
        sideId: draft.sideId,
        width: $.model.width,
        x: draft.x,
        y: draft.y,
        w: draft.w,
        h: draft.h,
        color: draft.color,
        shape: draft.shape,
        note: draft.note
      }
      const startedAt = $.model.refreshVersion
      return $.evolve({ pendingVersion: version, saving: true }).run(
        SaveImageMark.make({
          reviewId: $.props.review.id,
          request,
          version,
          startedAt
        })
      )
    },
    RequestedDraftCancel: ($) => {
      const reported = withDraftReport($.props, $.model, endDrawing($.model))
      return reported.event === undefined
        ? reported.model
        : $.set(reported.model).emit(reported.event)
    },
    CancelledDrawing: ($) => {
      const reported = withDraftReport($.props, $.model, endDrawing($.model))
      return reported.event === undefined
        ? reported.model
        : $.set(reported.model).emit(reported.event)
    },
    SavedImageMark: ($, { marker, version, startedAt }) => {
      const acknowledged = acknowledgeSaved($.model, marker, startedAt)
      if ($.model.draftVersion !== version) return acknowledged
      const reported = withDraftReport(
        $.props,
        $.model,
        endDrawing({ ...acknowledged, pendingVersion: null, saving: false })
      )
      return reported.event === undefined
        ? reported.model
        : $.set(reported.model).emit(reported.event)
    },
    SaveMarkFailed: ($, { error, version }) => {
      const failure = ReviewImageEvents.FailedImageMark({
        operation: "imageMarkFailed",
        error
      })
      return $.model.draftVersion === version
        ? $.evolve({ pendingVersion: null, saving: false }).emit(failure)
        : $.emit(failure)
    },
    RequestedDeleteMark: ($, { reviewId, markerId }) =>
      $.run(DeleteImageMark.make({ reviewId, markerId })),
    DeletedImageMark: ($, { markerId }) => ({
      ...$.model,
      markers: $.model.markers.filter((entry) => entry.id !== markerId),
      retained: $.model.retained.filter((entry) => entry.id !== markerId)
    }),
    DeleteMarkFailed: ($, { error }) =>
      $.emit(
        ReviewImageEvents.FailedImageMark({
          operation: "deleteFailed",
          error
        })
      ),
    RequestedSaveEditedMark: ($, { reviewId, markerId, change }) =>
      $.run(EditImageMark.make({ reviewId, markerId, change })),
    EditedImageMark: ($) => $.model,
    EditMarkFailed: ($, { error }) =>
      $.emit(
        ReviewImageEvents.FailedImageMark({
          operation: "markFailed",
          error
        })
      )
  },
  subscriptions: ({ props, model }) => [
    HtmlSubscription.onMediaQuery(
      props.config.mobileQuery,
      (mobile) => ImageViewerMessage.ChangedMobile({ mobile })
    ),
    ...(model.drawing
      ? [
          HtmlSubscription.onDocument(
            "keydown",
            ({
              key,
              composing,
              repeat,
              ctrl,
              meta,
              alt,
              editable,
              defaultPrevented,
              modal
            }) => {
              if (
                composing ||
                repeat ||
                ctrl ||
                meta ||
                editable ||
                defaultPrevented ||
                modal
              ) {
                return undefined
              }
              if (alt && !/^[^\p{L}\p{Nd}]$/u.test(key)) return undefined
              if (key.toLowerCase() !== "escape") return undefined
              return ImageViewerMessage.CancelledDrawing()
            },
            { preventDefault: true }
          )
        ]
      : [])
  ],
  view: (h, model) => {
    const props = h.props
    const translate = isReviewImageTranslate(props.translate)
      ? props.translate
      : translateNothing
    const review = props.review
    const labels = props.labels
    const config = props.config
    const sides = [...review.sides].sort((left, right) =>
      left.id.localeCompare(right.id)
    )
    const controls = controlsOf(props, model)
    const markedReview: ImageReview = { ...review, markers: model.markers }
    const bySide = {
      a: markersFor(markedReview, "a", model.width),
      b: markersFor(markedReview, "b", model.width)
    }
    const shownSides =
      !viewShowsMarks(model.view) &&
      sides.length === 2 &&
      sides.some((side) => shotAt(side, model.width) === undefined)
        ? []
        : sides
    const zoomHint = (zoom: ImageSize): string => {
      if (zoom === "fit") return translate("editors.image.fitHint")
      if (zoom === 100) return translate("editors.image.originalHint")
      if (zoom === 200) return translate("editors.image.doubleHint")
      return translate("editors.image.zoomHint", { zoom })
    }
    const draft = model.draft
    const draftSide = sides.find((side) => side.id === draft?.sideId)
    const draftCard =
      draft !== null &&
      controls.canDraw &&
      model.drawing &&
      draftSide !== undefined
        ? Card(h, "sm")
            .key(DRAFT_KEY)
            .class(CLASSES.draftCard)
            .attr("data-testid", "image-draft-card")
            .onMount(KeepViewStill())
            .children(
              CardHeader(h).children(
                CardTitle(h).children(
                  translate("editors.image.draft", {
                    label: draftSide.label,
                    width: model.width
                  })
                )
              ),
              CardContent(h).children(
                PictureMarkForm(h, {
                  key: FORM_KEY,
                  props: {
                    label: labels.form.note,
                    note: draft.note,
                    colorPicker: {
                      color: draft.color,
                      label: labels.form.color,
                      names: labels.form.colorNames
                    },
                    shapePicker: {
                      shape: draft.shape,
                      label: labels.form.shape,
                      names: labels.form.shapeNames
                    },
                    saveLabel: labels.form.save,
                    cancelLabel: labels.form.cancel,
                    cancelKey: config.cancelKey,
                    canSave: !model.saving,
                    disabled: model.saving,
                    focusNote: "start"
                  },
                  onEmit: {
                    ChangedNote: ({ note }) =>
                      ImageViewerMessage.ChangedDraftNote({ note }),
                    ChangedColor: ({ color }) =>
                      ImageViewerMessage.ChangedDraftColor({ color }),
                    ChangedShape: ({ shape }) =>
                      ImageViewerMessage.ChangedDraftShape({ shape }),
                    RequestedSave: () =>
                      ImageViewerMessage.RequestedDraftSave(),
                    RequestedCancel: () =>
                      ImageViewerMessage.RequestedDraftCancel()
                  }
                })
              )
            )
        : undefined
    const sideA = sides.find((side) => side.id === "a")
    const sideB = sides.find((side) => side.id === "b")
    const compare = translate("editors.image.compare", {
      first: sideA?.label ?? "",
      second: sideB?.label ?? ""
    })
    const markNames = sides.flatMap((side) =>
      bySide[side.id].map((marker) => ({
        id: marker.id,
        name: translate("editors.mark.target", {
          n: marker.n,
          label: side.label
        })
      }))
    )
    const rows = sides
      .flatMap((side) =>
        bySide[side.id].map((marker) => ({
          marker,
          label: side.label,
          labels: {
            note: translate("editors.mark.text", { n: marker.n }),
            edit: translate("editors.mark.editLabel", { n: marker.n }),
            delete: translate("editors.mark.deleteLabel", { n: marker.n })
          }
        }))
      )
      .sort((left, right) => left.marker.n - right.marker.n)
    return h.div
      .class(CLASSES.root)
      .attr("data-testid", VIEWER_TEST_ID)
      .onMount(RestoreDrawFocus({ request: model.focusRequest }))
      .children(
        ImageToolbar(h, {
          key: TOOLBAR_KEY,
          props: {
            widths: availableWidths(review).map((width) => ({
              value: width,
              label: translate("editors.pixels", { width }),
              hint: translate("editors.image.widthHint", { width })
            })),
            width: model.width,
            paired: sides.length === 2,
            mobile: model.mobile,
            views: labels.views,
            view: model.view,
            zooms: config.zooms.map((zoom) => ({
              value: zoom,
              label:
                zoom === "fit" ? translate("editors.fit") : String(zoom) + "%",
              hint: zoomHint(zoom)
            })),
            size: model.size,
            draftOpen: model.draft !== null,
            marks: {
              visible: model.visible,
              drawing: model.drawing,
              canDraw: controls.canDraw,
              canToggleVisible: controls.canToggleVisible
            },
            labels: labels.toolbar,
            ...(config.popup === undefined ? {} : { popup: config.popup })
          },
          onEmit: {
            ChangedWidth: ({ width }) =>
              ImageViewerMessage.ChangedWidth({ width }),
            ChangedView: ({ view }) =>
              ImageViewerMessage.ChangedView({ view }),
            ChangedSize: ({ size }) =>
              ImageViewerMessage.ChangedSize({ size }),
            ChangedMarksVisible: ({ visible }) =>
              ImageViewerMessage.ChangedMarksVisible({ visible }),
            ChangedDrawing: ({ drawing }) =>
              ImageViewerMessage.ChangedDrawing({ drawing })
          }
        }),
        draftCard,
        ImageWarnings(h, {
          sides: shownSides,
          width: model.width,
          labels: labels.warnings,
          formatMeasured: (side, shot) =>
            stripPartTags(
              translate("editors.image.measured", {
                label: side.label,
                width: shot.width,
                measured: shot.measuredWidth
              })
            )
        }),
        ImageViews(h, {
          key: "image-views",
          props: {
            sides,
            width: model.width,
            view: model.view,
            size: model.size,
            marks: {
              visible: model.visible,
              drawing: model.drawing,
              canDraw: controls.canDraw,
              ...(model.selectedId === null
                ? {}
                : { selectedId: model.selectedId }),
              draft: model.draft,
              bySide
            },
            labels: {
              missing: labels.imageViews.missing,
              compare,
              fadeAmount: labels.imageViews.fadeAmount,
              explainDifference: labels.imageViews.explainDifference,
              heightMismatch: labels.imageViews.heightMismatch
            },
            markNames,
            comparison: config.comparison,
            opacityPct: config.opacityPct
          },
          onEmit: {
            SelectedMark: ({ id }) =>
              ImageViewerMessage.SelectedMark({ id }),
            FinishedDrag: ({ sideId, rect }) =>
              ImageViewerMessage.FinishedDrag({ sideId, rect })
          }
        }),
        PictureMarkList(h, {
          key: MARK_LIST_KEY,
          props: {
            rows,
            ...(model.selectedId === null
              ? {}
              : { selectedId: model.selectedId }),
            ...(review.status === "waiting-user"
              ? { reviewId: review.id }
              : {}),
            labels: labels.list,
            cancelKey: config.cancelKey
          },
          onEmit: {
            SelectedMark: ({ id }) =>
              ImageViewerMessage.SelectedMark({ id }),
            RequestedEdit: () => undefined,
            RequestedDelete: ({ reviewId, markerId }) =>
              ImageViewerMessage.RequestedDeleteMark({ reviewId, markerId }),
            RequestedSave: ({ reviewId, markerId, change }) =>
              ImageViewerMessage.RequestedSaveEditedMark({
                reviewId,
                markerId,
                change
              }),
            RequestedCancelEdit: () => undefined
          }
        })
      )
  }
})

/**
 * The image review screen composed in Effect UI: the real `ReviewFrame`
 * around the real `ReviewSidePanel` and the image viewer with the shared
 * image toolbar, warnings, views, draft form and mark list. The screen
 * starts the mark save, edit and delete requests through the review state
 * API, keeps the locally saved marks across refreshes, reports failures
 * through its typed `FailedImageMark` event and reports the active draft
 * state through `ReportedDraft`. It navigates nowhere itself.
 */
export const ReviewImageScreen = <Msg, R = never>(
  h: Html.H<Msg>,
  options: ReviewImageScreenOptions<Msg, R>
) => {
  const viewer = ReviewImageViewer(h, {
    key: options.review.id,
    props: {
      review: options.review,
      config: options.config,
      labels: options.labels,
      translate: options.translate
    },
    onEmit: {
      FailedImageMark: ({ operation, error }) =>
        emitScreen(
          options.onEmit,
          ReviewImageEvents.FailedImageMark({ operation, error })
        ),
      ReportedDraft: ({ active }) =>
        emitScreen(
          options.onEmit,
          ReviewImageEvents.ReportedDraft({ active })
        )
    }
  })
  const sidePanel = ReviewSidePanel(h, {
    ...options.sidePanel,
    review: options.review,
    onEmit: {
      SelectedTab: ({ tab }) =>
        emitScreen(
          options.onEmit,
          ReviewSidePanelEvents.SelectedTab({ tab })
        ),
      RequestedDecision: ({ outcome, note, optionId }) =>
        emitScreen(
          options.onEmit,
          ReviewSidePanelEvents.RequestedDecision({
            outcome,
            note,
            ...(optionId === undefined ? {} : { optionId })
          })
        ),
      ChangedNote: ({ note }) =>
        emitScreen(
          options.onEmit,
          ReviewSidePanelEvents.ChangedNote({ note })
        ),
      ChangedComment: ({ text }) =>
        emitScreen(
          options.onEmit,
          ReviewSidePanelEvents.ChangedComment({ text })
        ),
      RequestedComment: ({ text }) =>
        emitScreen(
          options.onEmit,
          ReviewSidePanelEvents.RequestedComment({ text })
        )
    }
  })
  return ReviewFrame<Msg, R | View.Requirements<typeof sidePanel>>(h, {
    ...options.frame,
    review: options.review,
    children: viewer,
    panel: sidePanel,
    onEmit: {
      RequestedOpenReview: ({ reviewId }) =>
        emitScreen(
          options.onEmit,
          ReviewFrameEvents.RequestedOpenReview({ reviewId })
        ),
      RequestedBack: () =>
        emitScreen(options.onEmit, ReviewFrameEvents.RequestedBack())
    }
  })
}
