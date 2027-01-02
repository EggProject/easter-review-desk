import { MarkShape } from "@easter-review-desk/domain-schemas/mark"
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

const PICKER_KEY = "mark-shape"
const CLASSES = {
  root: "review-desk-mark-shape-picker",
  item: "review-desk-mark-shape-picker-item"
} as const

export { MarkShape }

export const isMarkShape = (value: unknown): value is MarkShape =>
  MarkShape.literals.some((shape) => shape === value)

export const MarkShapeNames = Schema.Struct({
  rect: Schema.String,
  ellipse: Schema.String
})

export type MarkShapeNames = typeof MarkShapeNames.Type

export const MarkShapePickerProps = Schema.Struct({
  shape: MarkShape,
  label: Schema.String,
  names: MarkShapeNames
})

export type MarkShapePickerProps = typeof MarkShapePickerProps.Type

export const MarkShapePickerEvents = UiSchema.TaggedEnum({
  ChangedShape: { shape: MarkShape }
})

export type MarkShapePickerEvents = typeof MarkShapePickerEvents.Type

const ICON_NAMES = {
  base: "lucide",
  rect: "lucide-square",
  ellipse: "lucide-circle"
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
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const
const SQUARE = { x: "3", y: "3", width: "18", height: "18", rx: "2" } as const
const CIRCLE = { cx: "12", cy: "12", r: "10" } as const

const shapeIcon = <Message>(h: Html.H<Message>, shape: MarkShape) =>
  h.svg.class(ICON_NAMES.base, ICON_NAMES[shape]).attrs(ICON_ATTRIBUTES).children(
    shape === "rect" ? h.rect.attrs(SQUARE) : h.circle.attrs(CIRCLE)
  )

/**
 * The shared mark shape picker of the web application and the Chrome
 * extension. It wraps the shared `ToggleGroup` as a small outline group of
 * the rectangle and ellipse icons and sends the chosen shape to the caller.
 */
export const MarkShapePicker = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly props: MarkShapePickerProps
    readonly onEmit?:
      | View.Child.Options<
        MarkShapePickerProps,
        MarkShapePickerEvents,
        NoInfer<Msg>
      >["onEmit"]
      | undefined
  }
) => {
  const { props } = options
  const items = MarkShape.literals.map((value) => ({ value }))
  return ToggleGroup(h, {
    key: PICKER_KEY,
    props: { value: [props.shape], items },
    onEmit: {
      Toggled: ({ value }) => {
        const next = MarkShape.literals.find((shape) => shape === value[0])
        if (next === undefined) return undefined
        const event = MarkShapePickerEvents.ChangedShape({ shape: next })
        const onEmit = options.onEmit
        if (onEmit === undefined) return undefined
        return typeof onEmit === "function"
          ? onEmit(event)
          : onEmit.ChangedShape(event)
      }
    },
    variant: "outline",
    size: "sm",
    view: (group) =>
      group
        .root(
          h.div
            .class(CLASSES.root)
            .attr("aria-label", props.label)
        )
        .children(
          MarkShape.literals.map((shape) =>
            group
              .item({
                element: h.button
                  .class(CLASSES.item)
                  .attr("aria-label", props.names[shape]),
                value: shape
              })
              .children(shapeIcon(h, shape))
          )
        )
  })
}
