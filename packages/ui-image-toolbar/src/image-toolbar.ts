import type {
  ImageSize,
  ImageView
} from "@easter-review-desk/review-state/image-toolbar-model"
import { viewShowsMarks } from "@easter-review-desk/review-state/lib/image-view"
import { Alert, AlertDescription } from "@easter-review-desk/ui-alert/alert"
import { Field, FieldLabel } from "@easter-review-desk/ui-field/field"
import { MobileImageToolbar } from "@easter-review-desk/ui-mobile-image-toolbar/mobile-image-toolbar"
import { PixelWidth } from "@easter-review-desk/ui-pixel-width/pixel-width"
import { Switch } from "@easter-review-desk/ui-switch/switch"
import { Toggle } from "@easter-review-desk/ui-toggle/toggle"
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"
import type { ToggleGroupParts } from "@easter-review-desk/ui-toggle-group/toggle-group"
import { Tooltip } from "@easter-review-desk/ui-tooltip/tooltip"
import { Schema } from "effect"
import type { View } from "effect/ui"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const WIDTH_KEY = "width"
const VIEW_KEY = "view"
const SIZE_KEY = "size"
const MARKS_SWITCH_ID = "image-toolbar-marks"
const VISIBILITY_KEY = "visibility"
const DRAWING_KEY = "drawing"
const TOOLBAR_TEST_ID = "image-toolbar"

export type { ImageSize, ImageView }

const IMAGE_VIEWS: ReadonlyArray<ImageView> = [
  "side",
  "stack",
  "slider",
  "fade",
  "difference"
]

const ImageViewSchema = Schema.Literals([
  "side",
  "stack",
  "slider",
  "fade",
  "difference"
])

const ImageSizeSchema = Schema.Union([Schema.Literal("fit"), Schema.Number])

const CLASSES = {
  root: "review-desk-image-toolbar",
  group: "review-desk-image-toolbar-group",
  option: "review-desk-image-toolbar-option",
  markField: "review-desk-image-toolbar-mark-field"
} as const

export const ImageToolbarWidthChoice = Schema.Struct({
  value: Schema.Number,
  label: Schema.String,
  hint: Schema.String
})

export type ImageToolbarWidthChoice = typeof ImageToolbarWidthChoice.Type

export const ImageToolbarZoomChoice = Schema.Struct({
  value: ImageSizeSchema,
  label: Schema.String,
  hint: Schema.String
})

export type ImageToolbarZoomChoice = typeof ImageToolbarZoomChoice.Type

export const ImageToolbarViewOption = Schema.Struct({
  label: Schema.String,
  hint: Schema.String
})

export type ImageToolbarViewOption = typeof ImageToolbarViewOption.Type

export const ImageToolbarViews = Schema.Struct({
  side: ImageToolbarViewOption,
  stack: ImageToolbarViewOption,
  slider: ImageToolbarViewOption,
  fade: ImageToolbarViewOption,
  difference: ImageToolbarViewOption
})

export type ImageToolbarViews = typeof ImageToolbarViews.Type

export const ImageToolbarMarks = Schema.Struct({
  visible: Schema.Boolean,
  drawing: Schema.Boolean,
  canDraw: Schema.Boolean,
  canToggleVisible: Schema.Boolean
})

export type ImageToolbarMarks = typeof ImageToolbarMarks.Type

export const ImageToolbarPopup = Schema.Struct({
  sideOffset: Schema.optional(Schema.Number),
  alignOffset: Schema.optional(Schema.Number)
})

export type ImageToolbarPopup = typeof ImageToolbarPopup.Type

export const ImageToolbarLabels = Schema.Struct({
  width: Schema.String,
  view: Schema.String,
  size: Schema.String,
  markTitle: Schema.String,
  drawToggle: Schema.String,
  toggleHint: Schema.String,
  drawHint: Schema.String,
  marksHint: Schema.String,
  settings: Schema.String,
  settingsHint: Schema.String,
  close: Schema.String,
  done: Schema.String,
  draw: Schema.String,
  cancel: Schema.String,
  mobileHint: Schema.String
})

export type ImageToolbarLabels = typeof ImageToolbarLabels.Type

export const ImageToolbarProps = Schema.Struct({
  widths: Schema.Array(ImageToolbarWidthChoice),
  width: Schema.Number,
  paired: Schema.Boolean,
  mobile: Schema.Boolean,
  views: ImageToolbarViews,
  view: ImageViewSchema,
  zooms: Schema.Array(ImageToolbarZoomChoice),
  size: ImageSizeSchema,
  draftOpen: Schema.Boolean,
  marks: ImageToolbarMarks,
  labels: ImageToolbarLabels,
  popup: Schema.optional(ImageToolbarPopup)
})

export type ImageToolbarProps = typeof ImageToolbarProps.Type

export const ImageToolbarEvents = UiSchema.TaggedEnum({
  ChangedWidth: { width: Schema.Number },
  ChangedView: { view: ImageViewSchema },
  ChangedSize: { size: ImageSizeSchema },
  ChangedMarksVisible: { visible: Schema.Boolean },
  ChangedDrawing: { drawing: Schema.Boolean }
})

export type ImageToolbarEvents = typeof ImageToolbarEvents.Type

const ImageToolbarMessage = UiSchema.TaggedEnum({
  ChangedWidth: { width: Schema.Number },
  ChangedView: { view: ImageViewSchema },
  ChangedSize: { size: ImageSizeSchema },
  ChangedMarksVisible: { visible: Schema.Boolean },
  ChangedDrawing: { drawing: Schema.Boolean }
})

const tooltipPosition = (popup: ImageToolbarPopup | undefined) => ({
  ...(popup?.sideOffset === undefined ? {} : { sideOffset: popup.sideOffset }),
  ...(popup?.alignOffset === undefined ? {} : { alignOffset: popup.alignOffset })
})

/**
 * The shared image toolbar of the web application and the Chrome extension.
 * On a narrow paired screen it delegates to the shared mobile toolbar and its
 * bottom settings sheet; otherwise it renders the inline width, view and zoom
 * choice groups and the mark visibility and drawing controls. The caller owns
 * every value, choice, hint and label and stores the emitted changes.
 */
export const ImageToolbar = Html.component({
  name: "ImageToolbar",
  props: ImageToolbarProps,
  model: Schema.Null,
  message: ImageToolbarMessage,
  events: ImageToolbarEvents
}).make({
  init: () => null,
  update: {
    ChangedWidth: ($, { width }) =>
      $.props.draftOpen || width === $.props.width
        ? $.model
        : $.emit(ImageToolbarEvents.ChangedWidth({ width })),
    ChangedView: ($, { view }) =>
      $.props.draftOpen || view === $.props.view
        ? $.model
        : $.emit(ImageToolbarEvents.ChangedView({ view })),
    ChangedSize: ($, { size }) =>
      size === $.props.size
        ? $.model
        : $.emit(ImageToolbarEvents.ChangedSize({ size })),
    ChangedMarksVisible: ($, { visible }) =>
      !$.props.marks.canToggleVisible || visible === $.props.marks.visible
        ? $.model
        : $.emit(ImageToolbarEvents.ChangedMarksVisible({ visible })),
    ChangedDrawing: ($, { drawing }) =>
      !$.props.marks.canDraw || drawing === $.props.marks.drawing
        ? $.model
        : $.emit(ImageToolbarEvents.ChangedDrawing({ drawing }))
  },
  view: (h) => {
    const props = h.props
    const labels = props.labels

    if (props.mobile && props.paired) {
      return MobileImageToolbar(h, {
        props: {
          widths: props.widths.map((entry) => ({
            value: entry.value,
            label: entry.label
          })),
          width: props.width,
          views: {
            side: props.views.side.label,
            stack: props.views.stack.label,
            slider: props.views.slider.label,
            fade: props.views.fade.label,
            difference: props.views.difference.label
          },
          view: props.view,
          zooms: props.zooms.map((entry) => ({
            value: entry.value,
            label: entry.label
          })),
          size: props.size,
          draftOpen: props.draftOpen,
          marks: props.marks,
          labels: {
            settings: labels.settings,
            settingsHint: labels.settingsHint,
            close: labels.close,
            width: labels.width,
            view: labels.view,
            size: labels.size,
            done: labels.done,
            markTitle: labels.markTitle,
            draw: labels.draw,
            cancel: labels.cancel,
            mobileHint: labels.mobileHint
          }
        },
        onEmit: {
          ChangedWidth: ({ width }) =>
            ImageToolbarMessage.ChangedWidth({ width }),
          ChangedView: ({ view }) => ImageToolbarMessage.ChangedView({ view }),
          ChangedSize: ({ size }) => ImageToolbarMessage.ChangedSize({ size }),
          ChangedMarksVisible: ({ visible }) =>
            ImageToolbarMessage.ChangedMarksVisible({ visible }),
          ChangedDrawing: ({ drawing }) =>
            ImageToolbarMessage.ChangedDrawing({ drawing })
        }
      })
    }

    const option = (
      group: ToggleGroupParts,
      value: string,
      hint: string,
      label: string,
      children: View.Input<typeof ImageToolbarMessage.Type>
    ) =>
      Tooltip(h, {
        key: value,
        props: tooltipPosition(props.popup),
        view: (tooltip) =>
          h.span.class(CLASSES.option).children(
            tooltip
              .trigger(group.item({ element: h.button.attr("aria-label", label), value }))
              .children(children),
            tooltip.positioner(h.div).children(
              tooltip.popup(h.div).children(
                hint,
                tooltip.arrow(h.div)
              )
            )
          )
      })

    const widthItems = props.widths.map((entry) => ({
      value: String(entry.value)
    }))
    const currentWidth = String(props.width)
    const widthGroup = ToggleGroup(h, {
      key: WIDTH_KEY,
      props: {
        value: widthItems.some((item) => item.value === currentWidth)
          ? [currentWidth]
          : [],
        items: widthItems,
        disabled: props.draftOpen
      },
      onEmit: {
        Toggled: ({ value }) => {
          const choice = props.widths.find(
            (entry) => String(entry.value) === value[0]
          )
          return choice === undefined ||
              props.draftOpen ||
              choice.value === props.width
            ? undefined
            : ImageToolbarMessage.ChangedWidth({ width: choice.value })
        }
      },
      variant: "outline",
      view: (group) =>
        group
          .root(
            h.div.class(CLASSES.group).attr("aria-label", labels.width)
          )
          .children(
            props.widths.map((entry) =>
              option(
                group,
                String(entry.value),
                entry.hint,
                entry.label,
                PixelWidth(h, entry.label)
              )
            )
          )
    })

    const viewItems = IMAGE_VIEWS.map((value) => ({ value }))
    const viewGroup = ToggleGroup(h, {
      key: VIEW_KEY,
      props: {
        value: [props.view],
        items: viewItems,
        disabled: props.draftOpen
      },
      onEmit: {
        Toggled: ({ value }) => {
          const next = IMAGE_VIEWS.find((view) => view === value[0])
          return next === undefined ||
              props.draftOpen ||
              next === props.view
            ? undefined
            : ImageToolbarMessage.ChangedView({ view: next })
        }
      },
      variant: "outline",
      view: (group) =>
        group
          .root(h.div.class(CLASSES.group).attr("aria-label", labels.view))
          .children(
            IMAGE_VIEWS.map((value) => {
              const choice = props.views[value]
              return option(group, value, choice.hint, choice.label, choice.label)
            })
          )
    })

    const zoomItems = props.zooms.map((entry) => ({
      value: String(entry.value)
    }))
    const currentSize = String(props.size)
    const zoomGroup = ToggleGroup(h, {
      key: SIZE_KEY,
      props: {
        value: zoomItems.some((item) => item.value === currentSize)
          ? [currentSize]
          : [],
        items: zoomItems
      },
      onEmit: {
        Toggled: ({ value }) => {
          const choice = props.zooms.find(
            (entry) => String(entry.value) === value[0]
          )
          return choice === undefined || choice.value === props.size
            ? undefined
            : ImageToolbarMessage.ChangedSize({ size: choice.value })
        }
      },
      variant: "outline",
      view: (group) =>
        group
          .root(h.div.class(CLASSES.group).attr("aria-label", labels.size))
          .children(
            props.zooms.map((entry) =>
              option(group, String(entry.value), entry.hint, entry.label, entry.label)
            )
          )
    })

    const switchId = h.id(MARKS_SWITCH_ID)
    const visibilityControl = Tooltip(h, {
      key: VISIBILITY_KEY,
      props: tooltipPosition(props.popup),
      view: (tooltip) =>
        h.span.class(CLASSES.option).children(
          tooltip.trigger(
            Switch(h, {
              props: {
                checked: props.marks.visible,
                disabled: !props.marks.canToggleVisible
              },
              onToggle: ({ checked }) =>
                ImageToolbarMessage.ChangedMarksVisible({ visible: checked })
            }).attr("id", switchId)
          ),
          tooltip.positioner(h.div).children(
            tooltip.popup(h.div).children(
              labels.toggleHint,
              tooltip.arrow(h.div)
            )
          )
        )
    })

    const drawingControl = Tooltip(h, {
      key: DRAWING_KEY,
      props: { ...tooltipPosition(props.popup), openOnFocus: false },
      view: (tooltip) =>
        h.span.class(CLASSES.option).children(
          tooltip.trigger(
            Toggle(h, {
              props: {
                pressed: props.marks.drawing,
                disabled: !props.marks.canDraw
              },
              onToggle: ({ pressed }) =>
                ImageToolbarMessage.ChangedDrawing({ drawing: pressed }),
              variant: "outline"
            })
              .attr("data-image-draw-toggle", "")
              .children(labels.drawToggle)
          ),
          tooltip.positioner(h.div).children(
            tooltip.popup(h.div).children(
              labels.drawHint,
              tooltip.arrow(h.div)
            )
          )
        )
    })

    const markField = Field(h, { orientation: "horizontal" })
      .class(CLASSES.markField)
      .children(
        visibilityControl,
        FieldLabel(h, { htmlFor: switchId }).children(labels.markTitle)
      )

    return h.div
      .class(CLASSES.root)
      .attr("data-testid", TOOLBAR_TEST_ID)
      .children(
        widthGroup,
        props.paired ? viewGroup : undefined,
        zoomGroup,
        markField,
        drawingControl,
        viewShowsMarks(props.view)
          ? undefined
          : Alert(h).children(
              AlertDescription(h).children(labels.marksHint)
            )
      )
  }
})
