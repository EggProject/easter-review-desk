import type {
  ImageSize,
  ImageView
} from "@easter-review-desk/review-state/image-toolbar-model"
import { viewShowsMarks } from "@easter-review-desk/review-state/lib/image-view"
import { Button } from "@easter-review-desk/ui-button/button"
import { Sheet, SheetHeader } from "@easter-review-desk/ui-sheet/sheet"
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const SMARTPHONE_ICON_CLASS = "lucide lucide-smartphone "
const TWO_COLUMNS_ICON_CLASS = "lucide lucide-columns-2 lucide-columns "
const TWO_ROWS_ICON_CLASS = "lucide lucide-rows-2 lucide-rows "
const SPLIT_SQUARE_HORIZONTAL_ICON_CLASS = "lucide lucide-square-axis-vertical lucide-square-split-horizontal lucide-split-square-horizontal "
const BLEND_ICON_CLASS = "lucide lucide-blend "
const CONTRAST_ICON_CLASS = "lucide lucide-contrast "
const ZOOM_IN_ICON_CLASS = "lucide lucide-zoom-in "
const SLIDERS_HORIZONTAL_ICON_CLASS = "lucide lucide-sliders-horizontal "
const CHECK_ICON_CLASS = "lucide lucide-check "
const EYE_ICON_CLASS = "lucide lucide-eye "
const EYE_OFF_ICON_CLASS = "lucide lucide-eye-off "
const PENCIL_LINE_ICON_CLASS = "lucide lucide-pencil-line "
const CLOSE_ICON_CLASS = "lucide lucide-x"
const WIDTH_KEY = "width"
const VIEW_KEY = "view"
const SIZE_KEY = "size"
const TOOLBAR_TEST_ID = "image-toolbar"
const SMARTPHONE_ICON_PATH = "M12 18h.01"
const TWO_COLUMNS_ICON_PATH = "M12 3v18"
const TWO_ROWS_ICON_PATH = "M3 12h18"
const SPLIT_SQUARE_HORIZONTAL_ICON_PATHS = [
  "M12 2v20",
  "M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3",
  "M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3"
] as const
const CONTRAST_ICON_PATH = "M12 18a6 6 0 0 0 0-12z"
const SLIDERS_HORIZONTAL_ICON_PATHS = [
  "M10 5H3",
  "M12 19H3",
  "M14 3v4",
  "M16 17v4",
  "M21 12h-9",
  "M21 19h-5",
  "M21 5h-7",
  "M8 10v4",
  "M8 12H3"
] as const
const CHECK_ICON_PATH = "M20 6 9 17l-5-5"
const EYE_ICON_PATH = "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"
const EYE_OFF_ICON_PATHS = [
  "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49",
  "M14.084 14.158a3 3 0 0 1-4.242-4.242",
  "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
  "m2 2 20 20"
] as const
const PENCIL_LINE_ICON_PATHS = [
  "M13 21h8",
  "m15 5 4 4",
  "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"
] as const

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
  root: "review-desk-mobile-image-toolbar",
  trigger: "review-desk-mobile-image-toolbar-trigger",
  width: "review-desk-mobile-image-toolbar-width",
  mode: "review-desk-mobile-image-toolbar-mode",
  modeLabel: "review-desk-mobile-image-toolbar-mode-label",
  icon: "review-desk-mobile-image-toolbar-icon",
  sheet: "review-desk-mobile-image-toolbar-sheet",
  body: "review-desk-mobile-image-toolbar-body",
  field: "review-desk-mobile-image-toolbar-field",
  fieldHeader: "review-desk-mobile-image-toolbar-field-header",
  widthValue: "review-desk-mobile-image-toolbar-width-value",
  choices: "review-desk-mobile-image-toolbar-choices",
  choice: "review-desk-mobile-image-toolbar-choice",
  viewIcon: "review-desk-mobile-image-toolbar-view-icon",
  done: "review-desk-mobile-image-toolbar-done",
  marks: "review-desk-mobile-image-toolbar-marks",
  marksButton: "review-desk-mobile-image-toolbar-marks-button",
  hint: "review-desk-mobile-image-toolbar-hint"
} as const

const ICON_ATTRIBUTES = {
  xmlns: "http://www.w3.org/2000/svg",
  width: "24",
  height: "24",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round"
} as const

const HIDDEN_ICON_ATTRIBUTES = {
  ...ICON_ATTRIBUTES,
  "aria-hidden": "true"
} as const

const INLINE_ICON_ATTRIBUTES = {
  ...HIDDEN_ICON_ATTRIBUTES,
  "data-icon": "inline-start"
} as const

const iconAttributes = (label: string) => ({
  ...ICON_ATTRIBUTES,
  "aria-label": label
})

const smartphoneIcon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(SMARTPHONE_ICON_CLASS + extraClass)
    .attrs(HIDDEN_ICON_ATTRIBUTES)
    .children(
      h.rect.attrs({
        x: String(6),
        y: String(2),
        width: String(12),
        height: String(20),
        rx: String(2),
        ry: String(2)
      }),
      h.path.attr("d", SMARTPHONE_ICON_PATH)
    )

const columns2Icon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(TWO_COLUMNS_ICON_CLASS + extraClass)
    .attrs(HIDDEN_ICON_ATTRIBUTES)
    .children(
      h.rect.attrs({
        width: String(18),
        height: String(18),
        x: String(3),
        y: String(3),
        rx: String(2)
      }),
      h.path.attr("d", TWO_COLUMNS_ICON_PATH)
    )

const rows2Icon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(TWO_ROWS_ICON_CLASS + extraClass)
    .attrs(HIDDEN_ICON_ATTRIBUTES)
    .children(
      h.rect.attrs({
        width: String(18),
        height: String(18),
        x: String(3),
        y: String(3),
        rx: String(2)
      }),
      h.path.attr("d", TWO_ROWS_ICON_PATH)
    )

const splitSquareHorizontalIcon = <Message>(
  h: Html.H<Message>,
  extraClass: string
) =>
  h.svg
    .class(
      SPLIT_SQUARE_HORIZONTAL_ICON_CLASS +
        extraClass
    )
    .attrs(HIDDEN_ICON_ATTRIBUTES)
    .children(
      h.path.attr("d", SPLIT_SQUARE_HORIZONTAL_ICON_PATHS[0]),
      h.path.attr(
        "d",
        SPLIT_SQUARE_HORIZONTAL_ICON_PATHS[1]
      ),
      h.path.attr(
        "d",
        SPLIT_SQUARE_HORIZONTAL_ICON_PATHS[2]
      )
    )

const blendIcon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(BLEND_ICON_CLASS + extraClass)
    .attrs(HIDDEN_ICON_ATTRIBUTES)
    .children(
      h.circle.attrs({ cx: String(15), cy: String(9), r: String(7) }),
      h.circle.attrs({ cx: String(9), cy: String(15), r: String(7) })
    )

const contrastIcon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(CONTRAST_ICON_CLASS + extraClass)
    .attrs(HIDDEN_ICON_ATTRIBUTES)
    .children(
      h.circle.attrs({ cx: String(12), cy: String(12), r: String(10) }),
      h.path.attr("d", CONTRAST_ICON_PATH)
    )

const viewIcon = <Message>(
  h: Html.H<Message>,
  view: ImageView,
  extraClass: string
) => {
  switch (view) {
    case "side":
      return columns2Icon(h, extraClass)
    case "stack":
      return rows2Icon(h, extraClass)
    case "slider":
      return splitSquareHorizontalIcon(h, extraClass)
    case "fade":
      return blendIcon(h, extraClass)
    case "difference":
      return contrastIcon(h, extraClass)
  }
}

const zoomInIcon = <Message>(
  h: Html.H<Message>,
  extraClass: string,
  label: string
) =>
  h.svg
    .class(ZOOM_IN_ICON_CLASS + extraClass)
    .attrs(iconAttributes(label))
    .children(
      h.circle.attrs({ cx: String(11), cy: String(11), r: String(8) }),
      h.line.attrs({ x1: String(21), x2: String(16.65), y1: String(21), y2: String(16.65) }),
      h.line.attrs({ x1: String(11), x2: String(11), y1: String(8), y2: String(14) }),
      h.line.attrs({ x1: String(8), x2: String(14), y1: String(11), y2: String(11) })
    )

const slidersHorizontalIcon = <Message>(
  h: Html.H<Message>,
  extraClass: string,
  label: string
) =>
  h.svg
    .class(SLIDERS_HORIZONTAL_ICON_CLASS + extraClass)
    .attrs(iconAttributes(label))
    .children(
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[0]),
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[1]),
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[2]),
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[3]),
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[4]),
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[5]),
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[6]),
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[7]),
      h.path.attr("d", SLIDERS_HORIZONTAL_ICON_PATHS[8])
    )

const checkIcon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(CHECK_ICON_CLASS + extraClass)
    .attrs(INLINE_ICON_ATTRIBUTES)
    .children(h.path.attr("d", CHECK_ICON_PATH))

const eyeIcon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(EYE_ICON_CLASS + extraClass)
    .attrs(INLINE_ICON_ATTRIBUTES)
    .children(
      h.path.attr(
        "d",
        EYE_ICON_PATH
      ),
      h.circle.attrs({ cx: String(12), cy: String(12), r: String(3) })
    )

const eyeOffIcon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(EYE_OFF_ICON_CLASS + extraClass)
    .attrs(INLINE_ICON_ATTRIBUTES)
    .children(
      h.path.attr(
        "d",
        EYE_OFF_ICON_PATHS[0]
      ),
      h.path.attr("d", EYE_OFF_ICON_PATHS[1]),
      h.path.attr(
        "d",
        EYE_OFF_ICON_PATHS[2]
      ),
      h.path.attr("d", EYE_OFF_ICON_PATHS[3])
    )

const pencilLineIcon = <Message>(h: Html.H<Message>, extraClass: string) =>
  h.svg
    .class(PENCIL_LINE_ICON_CLASS + extraClass)
    .attrs(INLINE_ICON_ATTRIBUTES)
    .children(
      h.path.attr("d", PENCIL_LINE_ICON_PATHS[0]),
      h.path.attr("d", PENCIL_LINE_ICON_PATHS[1]),
      h.path.attr(
        "d",
        PENCIL_LINE_ICON_PATHS[2]
      )
    )

const closeIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .class(CLOSE_ICON_CLASS)
    .attrs(HIDDEN_ICON_ATTRIBUTES)
    .children(
      h.path.attr("d", "M18 6 6 18"),
      h.path.attr("d", "m6 6 12 12")
    )

export const MobileImageToolbarWidthChoice = Schema.Struct({
  value: Schema.Number,
  label: Schema.String
})

export type MobileImageToolbarWidthChoice =
  typeof MobileImageToolbarWidthChoice.Type

export const MobileImageToolbarZoomChoice = Schema.Struct({
  value: ImageSizeSchema,
  label: Schema.String
})

export type MobileImageToolbarZoomChoice =
  typeof MobileImageToolbarZoomChoice.Type

export const MobileImageToolbarViews = Schema.Struct({
  side: Schema.String,
  stack: Schema.String,
  slider: Schema.String,
  fade: Schema.String,
  difference: Schema.String
})

export type MobileImageToolbarViews = typeof MobileImageToolbarViews.Type

export const MobileImageToolbarMarks = Schema.Struct({
  visible: Schema.Boolean,
  drawing: Schema.Boolean,
  canDraw: Schema.Boolean,
  canToggleVisible: Schema.Boolean
})

export type MobileImageToolbarMarks = typeof MobileImageToolbarMarks.Type

export const MobileImageToolbarLabels = Schema.Struct({
  settings: Schema.String,
  settingsHint: Schema.String,
  close: Schema.String,
  width: Schema.String,
  view: Schema.String,
  size: Schema.String,
  done: Schema.String,
  markTitle: Schema.String,
  draw: Schema.String,
  cancel: Schema.String,
  mobileHint: Schema.String
})

export type MobileImageToolbarLabels = typeof MobileImageToolbarLabels.Type

export const MobileImageToolbarProps = Schema.Struct({
  widths: Schema.Array(MobileImageToolbarWidthChoice),
  width: Schema.Number,
  views: MobileImageToolbarViews,
  view: ImageViewSchema,
  zooms: Schema.Array(MobileImageToolbarZoomChoice),
  size: ImageSizeSchema,
  draftOpen: Schema.Boolean,
  marks: MobileImageToolbarMarks,
  labels: MobileImageToolbarLabels
})

export type MobileImageToolbarProps = typeof MobileImageToolbarProps.Type

export const MobileImageToolbarEvents = UiSchema.TaggedEnum({
  ChangedWidth: { width: Schema.Number },
  ChangedView: { view: ImageViewSchema },
  ChangedSize: { size: ImageSizeSchema },
  ChangedMarksVisible: { visible: Schema.Boolean },
  ChangedDrawing: { drawing: Schema.Boolean }
})

export type MobileImageToolbarEvents = typeof MobileImageToolbarEvents.Type

const MobileImageToolbarMessage = UiSchema.TaggedEnum({
  RequestedOpenSheet: { triggerId: Schema.NullOr(Schema.String) },
  RequestedCloseSheet: {},
  ChosenWidth: { value: Schema.String },
  ChosenView: { value: Schema.String },
  ChosenSize: { value: Schema.String },
  ToggledMarksVisible: { visible: Schema.Boolean },
  ToggledDrawing: { drawing: Schema.Boolean }
})

const MobileImageToolbarModel = Schema.Struct({
  sheetOpen: Schema.Boolean
})

/**
 * The shared mobile image toolbar of the web application and the Chrome
 * extension. On narrow paired screens it collapses the width, view and zoom
 * choices into a bottom settings sheet, keeps the corner close and Done
 * controls, and shows the mark visibility and drawing buttons in the views
 * that display marks. The caller owns every value and every label; the
 * component keeps only the open state of the sheet and reports the requested
 * width, view, zoom and mark changes as typed events.
 */
export const MobileImageToolbar = Html.component({
  name: "MobileImageToolbar",
  props: MobileImageToolbarProps,
  model: MobileImageToolbarModel,
  message: MobileImageToolbarMessage,
  events: MobileImageToolbarEvents
}).make({
  init: () => ({ sheetOpen: false }),
  update: {
    RequestedOpenSheet: ($) => $.evolve({ sheetOpen: true }),
    RequestedCloseSheet: ($) => $.evolve({ sheetOpen: false }),
    ChosenWidth: ($, { value }) => {
      const choice = $.props.widths.find(
        (entry) => String(entry.value) === value
      )
      if (
        choice === undefined ||
        $.props.draftOpen ||
        choice.value === $.props.width
      ) {
        return $.model
      }
      return $.emit(MobileImageToolbarEvents.ChangedWidth({ width: choice.value }))
    },
    ChosenView: ($, { value }) => {
      const next = IMAGE_VIEWS.find((view) => view === value)
      if (
        next === undefined ||
        $.props.draftOpen ||
        next === $.props.view
      ) {
        return $.model
      }
      return $.emit(MobileImageToolbarEvents.ChangedView({ view: next }))
    },
    ChosenSize: ($, { value }) => {
      const choice = $.props.zooms.find(
        (entry) => String(entry.value) === value
      )
      if (choice === undefined || choice.value === $.props.size) {
        return $.model
      }
      return $.emit(MobileImageToolbarEvents.ChangedSize({ size: choice.value }))
    },
    ToggledMarksVisible: ($, { visible }) =>
      !$.props.marks.canToggleVisible || $.props.marks.visible === visible
        ? $.model
        : $.emit(MobileImageToolbarEvents.ChangedMarksVisible({ visible })),
    ToggledDrawing: ($, { drawing }) =>
      !$.props.marks.canDraw || $.props.marks.drawing === drawing
        ? $.model
        : $.emit(MobileImageToolbarEvents.ChangedDrawing({ drawing }))
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const widthChoice = props.widths.find(
      (entry) => entry.value === props.width
    )
    const widthLabel =
      widthChoice === undefined ? String(props.width) : widthChoice.label
    const zoomChoice = props.zooms.find((entry) => entry.value === props.size)
    const zoomLabel =
      zoomChoice === undefined ? String(props.size) : zoomChoice.label
    const viewLabel = props.views[props.view]
    const widthItems = props.widths.map((entry) => ({
      value: String(entry.value)
    }))
    const zoomItems = props.zooms.map((entry) => ({
      value: String(entry.value)
    }))
    const viewItems = IMAGE_VIEWS.map((value) => ({ value }))
    const currentWidthValue = String(props.width)

    const widthGroup = ToggleGroup(h, {
      key: WIDTH_KEY,
      props: {
        value: widthItems.some((item) => item.value === currentWidthValue)
          ? [currentWidthValue]
          : [],
        items: widthItems,
        disabled: props.draftOpen
      },
      onEmit: {
        Toggled: ({ value }) =>
          value[0] === undefined
            ? undefined
            : MobileImageToolbarMessage.ChosenWidth({ value: value[0] })
      },
      variant: "segment",
      spacing: 1,
      view: (group) =>
        group
          .root(h.div.class(CLASSES.choices).attr("aria-label", labels.width))
          .children(
            props.widths.map((entry) => {
              const value = String(entry.value)
              return group
                .item({
                  element: h.button
                    .class(CLASSES.choice)
                    .attr("aria-label", entry.label),
                  value
                })
                .key(value)
                .children(value)
            })
          )
    })

    const viewGroup = ToggleGroup(h, {
      key: VIEW_KEY,
      props: {
        value: [props.view],
        items: viewItems,
        disabled: props.draftOpen
      },
      onEmit: {
        Toggled: ({ value }) =>
          value[0] === undefined
            ? undefined
            : MobileImageToolbarMessage.ChosenView({ value: value[0] })
      },
      variant: "segment",
      spacing: 1,
      view: (group) =>
        group
          .root(h.div.class(CLASSES.choices).attr("aria-label", labels.view))
          .children(
            IMAGE_VIEWS.map((value) =>
              group
                .item({
                  element: h.button
                    .class(CLASSES.choice)
                    .attr("aria-label", props.views[value]),
                  value
                })
                .key(value)
                .children(viewIcon(h, value, CLASSES.viewIcon))
            )
          )
    })

    const zoomGroup = ToggleGroup(h, {
      key: SIZE_KEY,
      props: {
        value: zoomItems.some((item) => item.value === String(props.size))
          ? [String(props.size)]
          : [],
        items: zoomItems
      },
      onEmit: {
        Toggled: ({ value }) =>
          value[0] === undefined
            ? undefined
            : MobileImageToolbarMessage.ChosenSize({ value: value[0] })
      },
      variant: "segment",
      spacing: 1,
      view: (group) =>
        group
          .root(h.div.class(CLASSES.choices).attr("aria-label", labels.size))
          .children(
            props.zooms.map((entry) => {
              const value = String(entry.value)
              return group
                .item({
                  element: h.button
                    .class(CLASSES.choice)
                    .attr("aria-label", entry.label),
                  value
                })
                .key(value)
                .children(entry.label)
            })
          )
    })

    return Sheet(h, {
      props: { open: model.sheetOpen, side: "bottom" },
      onEmit: {
        RequestedOpen: ({ triggerId }) =>
          MobileImageToolbarMessage.RequestedOpenSheet({ triggerId }),
        RequestedClose: () => MobileImageToolbarMessage.RequestedCloseSheet(),
        Settled: () => undefined
      },
      view: (sheet) =>
        h.div
          .class(CLASSES.root)
          .attr("data-testid", TOOLBAR_TEST_ID)
          .children(
            sheet
              .trigger(Button(h, { variant: "outline" }))
              .class(CLASSES.trigger)
              .children(
                h.span.class(CLASSES.width).children(
                  smartphoneIcon(h, CLASSES.icon),
                  String(props.width)
                ),
                h.span.class(CLASSES.mode).children(
                  viewIcon(h, props.view, CLASSES.icon),
                  h.span.class(CLASSES.modeLabel).children(viewLabel)
                ),
                props.size === "fit"
                  ? zoomInIcon(h, CLASSES.icon, zoomLabel)
                  : zoomLabel,
                slidersHorizontalIcon(h, CLASSES.icon, labels.settings)
              ),
            sheet.portal(h.div)?.children(
              sheet.backdrop(h.div),
              sheet.popup(h.div).class(CLASSES.sheet).children(
                SheetHeader(h).children(
                  sheet.title(h.h2).children(labels.settings),
                  sheet.description(h.p).children(labels.settingsHint)
                ),
                h.div.class(CLASSES.body).children(
                  h.div.class(CLASSES.field).children(
                    h.div.class(CLASSES.fieldHeader).children(
                      h.span.children(labels.width),
                      h.span.class(CLASSES.widthValue).children(widthLabel)
                    ),
                    widthGroup
                  ),
                  h.div.class(CLASSES.field).children(
                    h.div.class(CLASSES.fieldHeader).children(
                      h.span.children(labels.view),
                      h.span.children(viewLabel)
                    ),
                    viewGroup
                  ),
                  zoomGroup,
                  Button(h, { element: sheet.close(h.button) })
                    .class(CLASSES.done)
                    .children(checkIcon(h, CLASSES.icon), labels.done)
                ),
                Button(h, { element: sheet.close(h.button) })
                  .class("review-desk-sheet-close")
                  .attr("aria-label", labels.close)
                  .children(closeIcon(h))
              )
            ),
            viewShowsMarks(props.view)
              ? h.div.class(CLASSES.marks).children(
                  Button(h, {
                    variant: "outline",
                    props: { disabled: !props.marks.canToggleVisible },
                    onPress: MobileImageToolbarMessage.ToggledMarksVisible({
                      visible: !props.marks.visible
                    })
                  })
                    .attr("data-slot", "button")
                    .attr(
                      "aria-pressed",
                      props.marks.visible ? "true" : "false"
                    )
                    .class(CLASSES.marksButton)
                    .children(
                      props.marks.visible
                        ? eyeIcon(h, CLASSES.icon)
                        : eyeOffIcon(h, CLASSES.icon),
                      labels.markTitle
                    ),
                  Button(h, {
                    props: { disabled: !props.marks.canDraw },
                    onPress: MobileImageToolbarMessage.ToggledDrawing({
                      drawing: !props.marks.drawing
                    })
                  })
                    .attr("data-slot", "button")
                    .attr("data-image-draw-toggle", "")
                    .attr(
                      "aria-pressed",
                      props.marks.drawing ? "true" : "false"
                    )
                    .class(CLASSES.marksButton)
                    .children(
                      pencilLineIcon(h, CLASSES.icon),
                      props.marks.drawing ? labels.cancel : labels.draw
                    )
                )
              : h.p.class(CLASSES.hint).children(labels.mobileHint)
          )
    })
  }
})
