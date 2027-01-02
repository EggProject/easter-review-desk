import {
  Marker,
  MarkColor,
  MarkShape,
  NormalizedCoordinate
} from "@easter-review-desk/domain-schemas/mark"
import {
  defaultMarkColor,
  markerColor
} from "@easter-review-desk/review-state/lib/mark-colors"
import { rectFromDrag } from "@easter-review-desk/review-state/lib/mark-view-drag"
import { markerShape } from "@easter-review-desk/review-state/lib/mark-view"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Tooltip } from "@easter-review-desk/ui-tooltip/tooltip"
import { Option, Schema, Stream } from "effect"
import { Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import {
  pointInBox,
  previewStyle,
  rectangleStyle
} from "./shape.ts"

const CLASSES = {
  root: "review-desk-picture-mark-overlay",
  mark: "review-desk-picture-mark-overlay-mark",
  markDrawing: "review-desk-picture-mark-overlay-mark-drawing",
  markLayer: "review-desk-picture-mark-overlay-mark-layer",
  markButton: "review-desk-picture-mark-overlay-mark-button",
  badge: "review-desk-picture-mark-overlay-badge",
  draft: "review-desk-picture-mark-overlay-draft",
  preview: "review-desk-picture-mark-overlay-preview",
  surface: "review-desk-picture-mark-overlay-surface"
} as const

const MARK_VARIABLE = "var(--mark-"
const MARK_FOREGROUND = "-foreground)"

function markTheme(color: MarkColor) {
  return {
    "--picture-mark-color": MARK_VARIABLE + color + ")",
    "--picture-mark-badge-foreground": MARK_VARIABLE + color + MARK_FOREGROUND
  }
}

const SURFACE_REFERENCE = "PictureMarkOverlaySurface"
const LOST_POINTER_CAPTURE = "lostpointercapture"
const surface = Html.ref(SURFACE_REFERENCE, "div")

const LostPointerCapture = Mount.makeStream(
  "PictureMarkOverlayLostPointerCapture",
  {},
  (node: HTMLElement) =>
    Stream.fromEventListener<PointerEvent>(node, LOST_POINTER_CAPTURE).pipe(
      Stream.map((event) => ({ pointerId: event.pointerId }))
    )
)

export const MarkerRect = Schema.Struct({
  x: NormalizedCoordinate,
  y: NormalizedCoordinate,
  w: NormalizedCoordinate,
  h: NormalizedCoordinate
})

export type MarkerRect = typeof MarkerRect.Type

/** The colour and the shape the next frame is drawn with. */
export const MarkPen = Schema.Struct({
  color: MarkColor,
  shape: MarkShape
})

export type MarkPen = typeof MarkPen.Type

export const PictureMarkDraft = Schema.Struct({
  x: NormalizedCoordinate,
  y: NormalizedCoordinate,
  w: NormalizedCoordinate,
  h: NormalizedCoordinate,
  color: Schema.optional(MarkColor),
  shape: Schema.optional(MarkShape)
})

export type PictureMarkDraft = typeof PictureMarkDraft.Type

export const PictureMarkName = Schema.Struct({
  id: Schema.String,
  name: Schema.String
})

export type PictureMarkName = typeof PictureMarkName.Type

export const PictureMarkOverlayProps = Schema.Struct({
  marks: Schema.Array(Marker),
  names: Schema.optional(Schema.Array(PictureMarkName)),
  draft: Schema.optional(Schema.NullOr(PictureMarkDraft)),
  pen: Schema.optional(MarkPen),
  drawing: Schema.optional(Schema.Boolean),
  selectedId: Schema.optional(Schema.String),
  selectable: Schema.optional(Schema.Boolean)
})

export type PictureMarkOverlayProps = typeof PictureMarkOverlayProps.Type

export const PictureMarkOverlayEvents = UiSchema.TaggedEnum({
  SelectedMark: { id: Schema.String },
  FinishedDrag: { rect: Schema.NullOr(MarkerRect) }
})

export type PictureMarkOverlayEvents = typeof PictureMarkOverlayEvents.Type

const PictureMarkOverlayMessage = UiSchema.TaggedEnum({
  SelectedMark: { id: Schema.String },
  StartedDrag: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number
  },
  MeasuredStart: {
    pointerId: Schema.Number,
    dragId: Schema.Number,
    startX: Schema.Number,
    startY: Schema.Number
  },
  StartUnavailable: {
    pointerId: Schema.Number,
    dragId: Schema.Number
  },
  MovedDrag: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number
  },
  MeasuredMove: {
    pointerId: Schema.Number,
    dragId: Schema.Number,
    endX: Schema.Number,
    endY: Schema.Number
  },
  MoveUnavailable: {},
  ReleasedPointer: {
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number
  },
  MeasuredFinish: {
    pointerId: Schema.Number,
    dragId: Schema.Number,
    endX: Schema.Number,
    endY: Schema.Number
  },
  FinishUnavailable: {
    pointerId: Schema.Number,
    dragId: Schema.Number
  },
  CancelledDrag: { pointerId: Schema.Number },
  ResetDrag: {}
})

const PictureMarkOverlayModel = Schema.Struct({
  pointerId: Schema.Number,
  dragId: Schema.Number,
  startX: Schema.Number,
  startY: Schema.Number,
  startReady: Schema.Boolean,
  startFailed: Schema.Boolean,
  releaseX: Schema.Number,
  releaseY: Schema.Number,
  released: Schema.Boolean,
  previewEndX: Schema.Number,
  previewEndY: Schema.Number,
  previewing: Schema.Boolean
})

const clearedDrag = {
  pointerId: -1,
  startX: 0,
  startY: 0,
  startReady: false,
  startFailed: false,
  releaseX: 0,
  releaseY: 0,
  released: false,
  previewEndX: 0,
  previewEndY: 0,
  previewing: false
} as const

const finishDragCommand = (
  pointerId: number,
  dragId: number,
  x: number,
  y: number
) =>
  HtmlCommand.measure(surface, (box) => {
    if (Option.isNone(box)) {
      return PictureMarkOverlayMessage.FinishUnavailable({ pointerId, dragId })
    }
    const end = pointInBox(box.value, x, y)
    if (end === undefined) {
      return PictureMarkOverlayMessage.FinishUnavailable({ pointerId, dragId })
    }
    return PictureMarkOverlayMessage.MeasuredFinish({
      pointerId,
      dragId,
      endX: end.x,
      endY: end.y
    })
  })

const markClasses = (drawing: boolean): string =>
  drawing ? `${CLASSES.mark} ${CLASSES.markDrawing}` : CLASSES.mark

const markAccessibleName = (
  names: ReadonlyArray<PictureMarkName> | undefined,
  marker: Marker
): string => {
  const named = names?.find((entry) => entry.id === marker.id)
  return named === undefined ? String(marker.n) : named.name
}

const markBadge = <Message>(h: Html.Tags<Message>, marker: Marker) =>
  Badge(h, marker.author === "agent" ? "default" : "secondary")
    .class(CLASSES.badge)
    .attr("data-color", markerColor(marker))
    .children(String(marker.n))

/**
 * The shared picture mark overlay of the web application and the Chrome
 * extension. It places the marks over the picture, shows the draft and the
 * drawing preview, and reports selected marks and finished drag rectangles to
 * the caller. Every accessible mark name and every note comes from the caller
 * already localised.
 */
export const PictureMarkOverlay = Html.component({
  name: "PictureMarkOverlay",
  props: PictureMarkOverlayProps,
  model: PictureMarkOverlayModel,
  message: PictureMarkOverlayMessage,
  events: PictureMarkOverlayEvents,
  restore: (model) => ({ ...clearedDrag, dragId: model.dragId })
}).make({
  init: () => ({ ...clearedDrag, dragId: 0 }),
  update: {
    SelectedMark: ($, { id }) =>
      $.emit(PictureMarkOverlayEvents.SelectedMark({ id })),
    StartedDrag: ($, { pointerId, x, y }) => {
      if ($.model.pointerId !== -1) return $.model
      const dragId = $.model.dragId + 1
      return $.evolve({
        ...clearedDrag,
        pointerId,
        dragId
      }).run(
        HtmlCommand.measure(surface, (box) => {
          if (Option.isNone(box)) {
            return PictureMarkOverlayMessage.StartUnavailable({
              pointerId,
              dragId
            })
          }
          const start = pointInBox(box.value, x, y)
          if (start === undefined) {
            return PictureMarkOverlayMessage.StartUnavailable({
              pointerId,
              dragId
            })
          }
          return PictureMarkOverlayMessage.MeasuredStart({
            pointerId,
            dragId,
            startX: start.x,
            startY: start.y
          })
        })
      )
    },
    MeasuredStart: ($, { pointerId, dragId, startX, startY }) => {
      if (
        $.model.pointerId !== pointerId ||
        $.model.dragId !== dragId ||
        $.model.startReady
      ) return $.model
      if ($.model.released) {
        return $.evolve({ startX, startY, startReady: true }).run(
          finishDragCommand(
            pointerId,
            dragId,
            $.model.releaseX,
            $.model.releaseY
          )
        )
      }
      return $.evolve({ startX, startY, startReady: true })
    },
    StartUnavailable: ($, { pointerId, dragId }) => {
      if (
        $.model.pointerId !== pointerId ||
        $.model.dragId !== dragId
      ) return $.model
      if ($.model.released) {
        return $.evolve(clearedDrag).emit(
          PictureMarkOverlayEvents.FinishedDrag({ rect: null })
        )
      }
      return $.evolve({ startReady: false, startFailed: true })
    },
    MovedDrag: ($, { pointerId, x, y }) => {
      if (
        $.model.pointerId !== pointerId ||
        $.model.released ||
        !$.model.startReady
      ) {
        return $.model
      }
      const dragId = $.model.dragId
      return $.run(
        HtmlCommand.measure(surface, (box) => {
          if (Option.isNone(box)) {
            return PictureMarkOverlayMessage.MoveUnavailable()
          }
          const end = pointInBox(box.value, x, y)
          if (end === undefined) {
            return PictureMarkOverlayMessage.MoveUnavailable()
          }
          return PictureMarkOverlayMessage.MeasuredMove({
            pointerId,
            dragId,
            endX: end.x,
            endY: end.y
          })
        })
      )
    },
    MeasuredMove: ($, { pointerId, dragId, endX, endY }) => {
      if (
        $.model.pointerId !== pointerId ||
        $.model.dragId !== dragId ||
        $.model.released
      ) return $.model
      return $.evolve({
        previewEndX: endX,
        previewEndY: endY,
        previewing: true
      })
    },
    MoveUnavailable: ($) => $.model,
    ReleasedPointer: ($, { pointerId, x, y }) => {
      if ($.model.pointerId !== pointerId || $.model.released) return $.model
      if ($.model.startFailed) {
        return $.evolve(clearedDrag).emit(
          PictureMarkOverlayEvents.FinishedDrag({ rect: null })
        )
      }
      const released = $.evolve({
        releaseX: x,
        releaseY: y,
        released: true
      })
      if (!$.model.startReady) return released
      return released.run(
        finishDragCommand(pointerId, $.model.dragId, x, y)
      )
    },
    MeasuredFinish: ($, { pointerId, dragId, endX, endY }) => {
      if (
        $.model.pointerId !== pointerId ||
        $.model.dragId !== dragId
      ) return $.model
      const rect = rectFromDrag(
        { x: $.model.startX, y: $.model.startY },
        { x: endX, y: endY }
      )
      return $.evolve(clearedDrag).emit(
        PictureMarkOverlayEvents.FinishedDrag({ rect })
      )
    },
    FinishUnavailable: ($, { pointerId, dragId }) => {
      if (
        $.model.pointerId !== pointerId ||
        $.model.dragId !== dragId
      ) return $.model
      return $.evolve(clearedDrag).emit(
        PictureMarkOverlayEvents.FinishedDrag({ rect: null })
      )
    },
    CancelledDrag: ($, { pointerId }) =>
      $.model.pointerId === pointerId && !$.model.released
        ? $.evolve(clearedDrag)
        : $.model,
    ResetDrag: ($) => $.evolve(clearedDrag)
  },
  onPropsChange: (props, previous) =>
    props.drawing !== true && previous.drawing === true
      ? PictureMarkOverlayMessage.ResetDrag()
      : undefined,
  view: (h, model) => {
    const marks = h.props.marks
    const drawing = h.props.drawing === true
    const selectable = h.props.selectable === true
    const draft = h.props.draft ?? null
    const penColor = h.props.pen?.color ?? draft?.color ?? defaultMarkColor
    const penShape = h.props.pen?.shape ?? draft?.shape ?? "rect"
    const selectedId = h.props.selectedId
    const draftNode = draft !== null && drawing
      ? h.div
        .class(CLASSES.draft)
        .attr("data-mark-draft", "")
        .attr("aria-hidden", "true")
        .attr("data-color", draft.color ?? defaultMarkColor)
        .attr("data-shape", draft.shape ?? "rect")
        .style({ ...rectangleStyle(draft), ...markTheme(draft.color ?? defaultMarkColor) })
      : undefined
    const previewNode = model.previewing
      ? h.div
        .class(CLASSES.preview)
        .attr("data-mark-preview", "")
        .attr("data-color", penColor)
        .attr("data-shape", penShape)
        .style({
          ...markTheme(penColor),
          ...previewStyle(
            { x: model.startX, y: model.startY },
            { x: model.previewEndX, y: model.previewEndY }
          )
        })
      : undefined
    const surfaceNode = drawing
      ? h.div
        .class(CLASSES.surface)
        .attr("aria-hidden", "true")
        .ref(surface)
        .onMount(
          LostPointerCapture().pipe(
            Mount.map(({ pointerId }) =>
              PictureMarkOverlayMessage.CancelledDrag({ pointerId })
            )
          )
        )
        .on(
          "pointerdown",
          ({ button, pointerId, x, y }) =>
            button !== 0 || model.pointerId !== -1
              ? undefined
              : PictureMarkOverlayMessage.StartedDrag({
                pointerId,
                x,
                y
              }),
          { capturePointer: true }
        )
        .on(
          "pointermove",
          ({ pointerId, x, y }) =>
            model.pointerId === pointerId && !model.released
              ? PictureMarkOverlayMessage.MovedDrag({ pointerId, x, y })
              : undefined
        )
        .on(
          "pointerup",
          ({ pointerId, x, y }) =>
            model.pointerId === pointerId && !model.released
              ? PictureMarkOverlayMessage.ReleasedPointer({
                pointerId,
                x,
                y
              })
              : undefined
        )
        .on(
          "pointercancel",
          ({ pointerId }) =>
            model.pointerId === pointerId && !model.released
              ? PictureMarkOverlayMessage.CancelledDrag({ pointerId })
              : undefined
        )
        .children(previewNode)
      : undefined
    return h.div.class(CLASSES.root).children(
      marks.map((marker) => {
        const color = markerColor(marker)
        const shape = markerShape(marker)
        const selected = selectedId === marker.id
        if (!selectable) {
          return h.div
            .key(marker.id)
            .class(CLASSES.mark)
            .attr("aria-hidden", "true")
            .attr("data-color", color)
            .attr("data-shape", shape)
            .style({ ...rectangleStyle(marker), ...markTheme(color) })
            .children(markBadge(h, marker))
        }
        return Tooltip(h, {
          key: marker.id,
          props: {},
          onEmit: {
            Opened: () => undefined,
            Closed: () => undefined
          },
          view: (tooltip) =>
            h.div.class(CLASSES.markLayer).children(
              tooltip
                .trigger(
                  h.button
                    .class(markClasses(drawing), CLASSES.markButton)
                    .attr("type", "button")
                    .attr("data-color", color)
                    .attr("data-shape", shape)
                    .attr(
                      "aria-label",
                      markAccessibleName(h.props.names, marker)
                    )
                    .attr("aria-current", selected ? "true" : undefined)
                    .style({ ...rectangleStyle(marker), ...markTheme(color) })
                    .on("click", () =>
                      PictureMarkOverlayMessage.SelectedMark({
                        id: marker.id
                      })
                    )
                )
                .children(markBadge(h, marker)),
              tooltip.positioner(h.div).children(
                tooltip.popup(h.div).children(
                  tooltip.arrow(h.div),
                  marker.note
                )
              )
            )
        })
      }),
      draftNode,
      surfaceNode
    )
  }
})
