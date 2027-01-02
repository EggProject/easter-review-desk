import {
  MarkColor,
  MarkShape,
  Marker,
  NormalizedCoordinate
} from "@easter-review-desk/domain-schemas/mark"
import { Side } from "@easter-review-desk/domain-schemas/media"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import type {
  ImageSize,
  ImageView
} from "@easter-review-desk/review-state/image-toolbar-model"
import { shotAt, viewShowsMarks } from "@easter-review-desk/review-state/lib/image-view"
import { CompareSlider } from "@easter-review-desk/ui-compare-slider/compare-slider"
import { Empty, EmptyHeader, EmptyTitle } from "@easter-review-desk/ui-empty/empty"
import {
  MarkerRect,
  PictureMarkName,
  PictureMarkOverlay
} from "@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import { Slider } from "@easter-review-desk/ui-slider/slider"
import { Schema } from "effect"
import type { View } from "effect/ui"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const SIDE_BY_SIDE_TEST_ID = "image-side-by-side"
const MISSING_KEY = "missing"
const SHOT_FRAME_TEST_ID = "image-shot-frame"
const SHOT_TEST_ID = "image-shot"
const COMPARISON_TEST_ID = "image-comparison"
const FADE_ROW_KEY = "fade-row"
const DIFFERENCE_INFO_KEY = "difference-info"
const STAGE_KEY = "stage"
const DIFFERENCE_TEST_ID = "image-difference"
const FIRST_SIDE = "a"
const LAYER_TEST_ID = "image-layer"
const SECOND_SIDE = "b"
const DIFFERENCE_MODE = "difference"
const DIFFERENCE_STRIP_TEST_ID = "image-difference-strip"
const PIXEL_UNIT = "px"
const FITTED_FLEX = "0 1 "
const STAGE_WIDTH = "width:"
const FITTED_WIDTH = "width:100%;max-width:"
const ASPECT_RATIO = ";aspect-ratio:"

function pixels(width: number) {
  return String(width) + PIXEL_UNIT
}

export type { ImageSize, ImageView }

const CLASSES = {
  root: "review-desk-image-views",
  sideBySide: "review-desk-image-views-side-by-side",
  stacked: "review-desk-image-views-stacked",
  sideFitted: "review-desk-image-views-side-fitted",
  sideShrink: "review-desk-image-views-side-shrink",
  sideStacked: "review-desk-image-views-side-stacked",
  shotFrame: "review-desk-image-views-shot-frame",
  image: "review-desk-image-views-image",
  comparison: "review-desk-image-views-comparison",
  fadeRow: "review-desk-image-views-fade-row",
  fadeSlider: "review-desk-image-views-fade-slider",
  stage: "review-desk-image-views-stage",
  layer: "review-desk-image-views-layer",
  layerAbsolute: "review-desk-image-views-layer-absolute",
  differenceStrip: "review-desk-image-views-difference-strip"
} as const

const SideIdSchema = Schema.Literals(["a", "b"])
type SideId = typeof SideIdSchema.Type

const ImageViewSchema = Schema.Literals([
  "side",
  "stack",
  "slider",
  "fade",
  "difference"
])

const ImageSizeSchema = Schema.Union([Schema.Literal("fit"), Schema.Number])

export const ImageViewsLabels = Schema.Struct({
  missing: Schema.String,
  compare: Schema.String,
  fadeAmount: Schema.String,
  explainDifference: Schema.String,
  heightMismatch: Schema.String
})

export type ImageViewsLabels = typeof ImageViewsLabels.Type

export const ImageViewsMarkDraft = Schema.Struct({
  x: NormalizedCoordinate,
  y: NormalizedCoordinate,
  w: NormalizedCoordinate,
  h: NormalizedCoordinate,
  sideId: SideIdSchema,
  note: Schema.String,
  color: MarkColor,
  shape: MarkShape
})

export type ImageViewsMarkDraft = typeof ImageViewsMarkDraft.Type

export const ImageViewsMarks = Schema.Struct({
  visible: Schema.Boolean,
  drawing: Schema.Boolean,
  canDraw: Schema.Boolean,
  selectedId: Schema.optional(Schema.String),
  draft: Schema.NullOr(ImageViewsMarkDraft),
  bySide: Schema.Struct({
    a: Schema.Array(Marker),
    b: Schema.Array(Marker)
  })
})

export type ImageViewsMarks = typeof ImageViewsMarks.Type

export const ImageViewsComparison = Schema.Struct({
  defaultValue: Schema.Number,
  step: Schema.Number,
  interaction: Schema.Literals(["drag", "hover"]),
  orientation: Schema.Literals(["horizontal", "vertical"])
})

export type ImageViewsComparison = typeof ImageViewsComparison.Type

export const ImageViewsProps = Schema.Struct({
  sides: Schema.Array(Side),
  width: Schema.Number,
  view: ImageViewSchema,
  size: ImageSizeSchema,
  marks: ImageViewsMarks,
  labels: ImageViewsLabels,
  markNames: Schema.optional(Schema.Array(PictureMarkName)),
  comparison: ImageViewsComparison,
  opacityPct: Schema.Number
})

export type ImageViewsProps = typeof ImageViewsProps.Type

export const ImageViewsEvents = UiSchema.TaggedEnum({
  SelectedMark: { id: Schema.String },
  FinishedDrag: { sideId: SideIdSchema, rect: Schema.NullOr(MarkerRect) }
})

export type ImageViewsEvents = typeof ImageViewsEvents.Type

const ImageViewsMessage = UiSchema.TaggedEnum({
  SelectedMark: { id: Schema.String },
  FinishedDrag: { sideId: SideIdSchema, rect: Schema.NullOr(MarkerRect) },
  ChangedOpacity: { value: Schema.Number }
})

type ImageViewsMessageValue = typeof ImageViewsMessage.Type

const ImageViewsModel = Schema.Struct({ opacity: Schema.Number })

function missingImage<Message>(
  h: Html.H<Message>,
  text: string,
  key?: string
) {
  const empty = key === undefined ? Empty(h) : Empty(h).key(key)
  return empty.children(
    EmptyHeader(h).children(EmptyTitle(h).children(text))
  )
}

function imageWidthStyle(width: number, size: ImageSize): Html.Style {
  if (size === "fit") {
    return { width: "100%", maxWidth: pixels(width) }
  }
  return { width: pixels(width * (size / 100)) }
}

function layerWidthStyle(shot: Shot, stageWidth: number): Html.Style {
  const percent = stageWidth > 0 ? (shot.measuredWidth / stageWidth) * 100 : 100
  return { width: `${String(percent)}%` }
}

interface ComparisonStage {
  readonly stageWidth: number
  readonly stageHeight: number
  readonly style: Html.Style
  readonly text: string
}

function comparisonStage(
  shotA: Shot,
  shotB: Shot,
  size: ImageSize
): ComparisonStage {
  const stageWidth = Math.max(shotA.measuredWidth, shotB.measuredWidth)
  const stageHeight = Math.max(shotA.height, shotB.height)
  const aspectRatio = `${String(stageWidth)} / ${String(stageHeight)}`
  if (size === "fit") {
    const maxWidth = pixels(stageWidth)
    return {
      stageWidth,
      stageHeight,
      style: { width: "100%", maxWidth, aspectRatio },
      text: FITTED_WIDTH + maxWidth + ASPECT_RATIO + aspectRatio
    }
  }
  const width = pixels(stageWidth * (size / 100))
  return {
    stageWidth,
    stageHeight,
    style: { width, aspectRatio },
    text: STAGE_WIDTH + width + ASPECT_RATIO + aspectRatio
  }
}

function unmatchedStripStyle(
  shotA: Shot,
  shotB: Shot,
  stageWidth: number,
  stageHeight: number
): Html.Style | null {
  const wider = shotA.measuredWidth >= shotB.measuredWidth ? shotA : shotB
  const narrower = wider === shotA ? shotB : shotA
  const extraWidth = wider.measuredWidth - narrower.measuredWidth
  if (extraWidth <= 0) return null
  return {
    left: `${String((narrower.measuredWidth / stageWidth) * 100)}%`,
    width: `${String((extraWidth / stageWidth) * 100)}%`,
    height: `${String((wider.height / stageHeight) * 100)}%`
  }
}

interface SideBySideOptions {
  readonly sides: ReadonlyArray<Side>
  readonly width: number
  readonly size: ImageSize
  readonly stacked: boolean
  readonly marks: ImageViewsMarks
  readonly markNames: ImageViewsProps["markNames"]
  readonly missing: string
}

function sideMarkOverlay(
  h: Html.H<ImageViewsMessageValue>,
  side: Side,
  marks: ImageViewsMarks,
  markNames: ImageViewsProps["markNames"]
) {
  const draftValue = marks.draft
  const draft = draftValue !== null && draftValue.sideId === side.id
    ? {
        x: draftValue.x,
        y: draftValue.y,
        w: draftValue.w,
        h: draftValue.h,
        color: draftValue.color,
        shape: draftValue.shape
      }
    : null
  return PictureMarkOverlay(h, {
    key: side.id,
    props: {
      marks: marks.visible ? marks.bySide[side.id] : [],
      ...(markNames === undefined ? {} : { names: markNames }),
      draft,
      drawing: marks.canDraw && marks.drawing,
      ...(marks.selectedId === undefined
        ? {}
        : { selectedId: marks.selectedId }),
      selectable: true
    },
    onEmit: {
      SelectedMark: ({ id }) => ImageViewsMessage.SelectedMark({ id }),
      FinishedDrag: ({ rect }) =>
        ImageViewsMessage.FinishedDrag({ sideId: side.id, rect })
    }
  })
}

function sideBySide(
  h: Html.H<ImageViewsMessageValue>,
  options: SideBySideOptions
) {
  const { sides, width, size, stacked, marks } = options
  return h.div
    .class(CLASSES.sideBySide, stacked && CLASSES.stacked)
    .attr("data-testid", SIDE_BY_SIDE_TEST_ID)
    .children(
      sides.map((side) => {
        const shot = shotAt(side, width)
        // A fitted column is as wide as its picture at most, so two narrow pictures stand next to each other and not half a screen apart.
        const fitted = !stacked && size === "fit"
        const style: Html.Style = fitted
          ? { flex: FITTED_FLEX + pixels(shot?.width ?? width) }
          : size === "fit"
            ? {}
            : imageWidthStyle(width, size)
        return h.div
          .key(side.id)
          .attr("data-side", side.id)
          .class(
            fitted ? CLASSES.sideFitted : CLASSES.sideShrink,
            stacked && CLASSES.sideStacked
          )
          .style(style)
          .children(
            h.p.children(side.label),
            shot === undefined
              ? missingImage(h, options.missing, MISSING_KEY)
              : h.div
                  .key(shot.id)
                  .attr("data-testid", SHOT_FRAME_TEST_ID)
                  .class(CLASSES.shotFrame)
                  .style(imageWidthStyle(shot.width, size))
                  .children(
                    h.img
                      .attr("draggable", String(false))
                      .attr("data-testid", SHOT_TEST_ID)
                      .attr("data-side", side.id)
                      .attr("src", shot.src)
                      .attr("alt", side.label)
                      .attr("width", String(shot.measuredWidth))
                      .attr("height", String(shot.height))
                      .class(CLASSES.image),
                    sideMarkOverlay(h, side, marks, options.markNames)
                  )
          )
      })
    )
}

interface DragComparisonOptions {
  readonly a: Side
  readonly b: Side
  readonly shotA: Shot
  readonly shotB: Shot
  readonly size: ImageSize
  readonly labels: ImageViewsLabels
  readonly comparison: ImageViewsComparison
}

function dragComparison(
  h: Html.H<ImageViewsMessageValue>,
  options: DragComparisonOptions
) {
  const stage = comparisonStage(options.shotA, options.shotB, options.size)
  const layer = (sideId: SideId, label: string, shot: Shot) =>
    h.img
      .attr("draggable", String(false))
      .attr("data-testid", LAYER_TEST_ID)
      .attr("data-side", sideId)
      .attr("src", shot.src)
      .attr("alt", label)
      .class(CLASSES.layer)
      .style(layerWidthStyle(shot, stage.stageWidth))
  return h.div
    .attr("data-testid", "image-drag-comparison")
    .style(stage.style)
    .children(
      CompareSlider(h, {
        props: {
          defaultValue: options.comparison.defaultValue,
          step: options.comparison.step,
          interaction: options.comparison.interaction,
          orientation: options.comparison.orientation,
          label: options.labels.compare,
          beforeLabel: options.a.label,
          afterLabel: options.b.label,
          style: stage.text
        },
        onEmit: { ValueChanged: () => undefined },
        slots: {
          before: layer("b", options.b.label, options.shotB),
          after: layer("a", options.a.label, options.shotA)
        }
      })
    )
}

interface ComparisonOptions {
  readonly a: Side
  readonly b: Side
  readonly shotA: Shot
  readonly shotB: Shot
  readonly view: ImageView
  readonly size: ImageSize
  readonly labels: ImageViewsLabels
  readonly opacity: number
}

function comparison(
  h: Html.H<ImageViewsMessageValue>,
  options: ComparisonOptions
) {
  const stage = comparisonStage(options.shotA, options.shotB, options.size)
  const strip =
    options.view === "difference"
      ? unmatchedStripStyle(
          options.shotA,
          options.shotB,
          stage.stageWidth,
          stage.stageHeight
        )
      : null
  const layerWidthA = layerWidthStyle(options.shotA, stage.stageWidth)
  const layerWidthB = layerWidthStyle(options.shotB, stage.stageWidth)
  return h.div
    .class(CLASSES.comparison)
    .attr("data-testid", COMPARISON_TEST_ID)
    .children(
      options.view === "fade"
        ? h.div
            .key(FADE_ROW_KEY)
            .class(CLASSES.fadeRow)
            .children(
              h.span.children(options.a.label),
              Slider(h, {
                props: { value: options.opacity },
                onEmit: {
                  Moved: ({ value }) =>
                    typeof value === "number"
                      ? ImageViewsMessage.ChangedOpacity({ value })
                      : undefined,
                  Committed: () => undefined
                },
                ariaLabel: options.labels.fadeAmount,
                class: CLASSES.fadeSlider
              }),
              h.span.children(options.b.label)
            )
        : undefined,
      options.view === "difference"
        ? h.div.key(DIFFERENCE_INFO_KEY).children(
            h.p.children(options.labels.explainDifference),
            options.shotA.height !== options.shotB.height
              ? h.p.children(options.labels.heightMismatch)
              : undefined
          )
        : undefined,
      h.div
        .key(STAGE_KEY)
        .class(CLASSES.stage)
        .attr(
          "data-testid",
          options.view === "difference" ? DIFFERENCE_TEST_ID : undefined
        )
        .style(stage.style)
        .children(
          h.img
            .attr("draggable", String(false))
            .attr("data-testid", LAYER_TEST_ID)
            .attr("data-side", FIRST_SIDE)
            .attr("src", options.shotA.src)
            .attr("alt", options.a.label)
            .class(CLASSES.layer, CLASSES.layerAbsolute)
            .style({
              ...layerWidthA,
              ...(options.view === "fade"
                ? { opacity: options.opacity === 100 ? String(0) : String(1) }
                : {})
            }),
          h.img
            .attr("draggable", String(false))
            .attr("data-testid", LAYER_TEST_ID)
            .attr("data-side", SECOND_SIDE)
            .attr("src", options.shotB.src)
            .attr("alt", options.b.label)
            .class(CLASSES.layer, CLASSES.layerAbsolute)
            .style({
              ...layerWidthB,
              ...(options.view === "fade"
                ? { opacity: String(options.opacity / 100) }
                : { mixBlendMode: DIFFERENCE_MODE })
            }),
          strip === null
            ? undefined
            : h.div
                .attr("data-testid", DIFFERENCE_STRIP_TEST_ID)
                .attr("aria-hidden", "true")
                .class(CLASSES.differenceStrip)
                .style(strip)
        )
    )
}

function showsComparison(props: ImageViewsProps): boolean {
  if (props.view !== "fade" && props.view !== "difference") return false
  return [FIRST_SIDE, SECOND_SIDE].every(id =>
    props.sides.some(side => side.id === id && shotAt(side, props.width) !== undefined)
  )
}

function imageViewsContent(
  h: Html.H<ImageViewsMessageValue>,
  props: ImageViewsProps,
  opacity: number
): View.Content<ImageViewsMessageValue> {
  const a = props.sides.find((side) => side.id === "a")
  const b = props.sides.find((side) => side.id === "b")
  const shotA = a === undefined ? undefined : shotAt(a, props.width)
  const shotB = b === undefined ? undefined : shotAt(b, props.width)
  if (viewShowsMarks(props.view) || props.sides.length === 1) {
    return sideBySide(h, {
      sides: props.sides,
      width: props.width,
      size: props.size,
      stacked: props.view === "stack",
      marks: props.marks,
      markNames: props.markNames,
      missing: props.labels.missing
    })
  }
  if (
    props.view === "slider" &&
    a !== undefined &&
    b !== undefined &&
    shotA !== undefined &&
    shotB !== undefined
  ) {
    return dragComparison(h, {
      a,
      b,
      shotA,
      shotB,
      size: props.size,
      labels: props.labels,
      comparison: props.comparison
    })
  }
  if (a !== undefined && b !== undefined && shotA !== undefined && shotB !== undefined) {
    return comparison(h, {
      a,
      b,
      shotA,
      shotB,
      view: props.view,
      size: props.size,
      labels: props.labels,
      opacity
    })
  }
  return missingImage(h, props.labels.missing)
}

/**
 * The shared image views of the web application and the Chrome extension. It
 * shows the paired pictures side by side or stacked with their marks, the
 * draggable comparison, the fade and difference overlays, or the missing
 * picture placeholder, inside a two-axis scroll area. The caller supplies the
 * sides, the selected width, view and size, the mark state, the translated
 * labels and mark names, the comparison settings and the initial fade amount;
 * the component owns only the fade amount and reports selected marks and
 * finished drag rectangles as typed events.
 */
export const ImageViews = Html.component({
  name: "ImageViews",
  props: ImageViewsProps,
  model: ImageViewsModel,
  message: ImageViewsMessage,
  events: ImageViewsEvents
}).make({
  init: ($) => ({ opacity: $.props.opacityPct }),
  onPropsChange: (props, previous) =>
    showsComparison(props) && !showsComparison(previous)
      ? ImageViewsMessage.ChangedOpacity({ value: props.opacityPct })
      : undefined,
  update: {
    SelectedMark: ($, { id }) =>
      $.emit(ImageViewsEvents.SelectedMark({ id })),
    FinishedDrag: ($, { sideId, rect }) =>
      $.emit(ImageViewsEvents.FinishedDrag({ sideId, rect })),
    ChangedOpacity: ($, { value }) => $.evolve({ opacity: value })
  },
  view: (h, model) =>
    h.div
      .class(CLASSES.root)
      .attr("data-testid", "image-views")
      .attr("data-view", h.props.view)
      .children(
        ScrollArea(h, {
          orientation: "both",
          children: [imageViewsContent(h, h.props, model.opacity)]
        })
      )
})
