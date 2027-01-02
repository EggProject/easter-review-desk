import { MarkColor } from "@easter-review-desk/domain-schemas/mark"
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

const MARK_VARIABLE = "var(--mark-"
const PICKER_KEY = "mark-color"
const CLASSES = {
  root: "review-desk-mark-color-picker",
  item: "review-desk-mark-color-picker-item",
  swatch: "review-desk-mark-color-picker-swatch"
} as const

export { MarkColor }

export const isMarkColor = (value: unknown): value is MarkColor =>
  MarkColor.literals.some((color) => color === value)

export const MarkColorNames = Schema.Struct({
  red: Schema.String,
  blue: Schema.String,
  green: Schema.String,
  yellow: Schema.String,
  purple: Schema.String
})

export type MarkColorNames = typeof MarkColorNames.Type

export const MarkColorPickerProps = Schema.Struct({
  color: MarkColor,
  label: Schema.String,
  names: MarkColorNames
})

export type MarkColorPickerProps = typeof MarkColorPickerProps.Type

export const MarkColorPickerEvents = UiSchema.TaggedEnum({
  ChangedColor: { color: MarkColor }
})

export type MarkColorPickerEvents = typeof MarkColorPickerEvents.Type

/**
 * The shared mark color picker of the web application and the Chrome
 * extension. It wraps the shared `ToggleGroup` as a small outline group of
 * five palette swatches and sends the chosen color to the caller.
 */
export const MarkColorPicker = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly props: MarkColorPickerProps
    readonly onEmit?:
      | View.Child.Options<
        MarkColorPickerProps,
        MarkColorPickerEvents,
        NoInfer<Msg>
      >["onEmit"]
      | undefined
  }
) => {
  const { props } = options
  const items = MarkColor.literals.map((value) => ({ value }))
  return ToggleGroup(h, {
    key: PICKER_KEY,
    props: { value: [props.color], items },
    onEmit: {
      Toggled: ({ value }) => {
        const next = MarkColor.literals.find((color) => color === value[0])
        if (next === undefined) return undefined
        const event = MarkColorPickerEvents.ChangedColor({ color: next })
        const onEmit = options.onEmit
        if (onEmit === undefined) return undefined
        return typeof onEmit === "function"
          ? onEmit(event)
          : onEmit.ChangedColor(event)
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
          MarkColor.literals.map((color) =>
            group
              .item({
                element: h.button
                  .class(CLASSES.item)
                  .attr("aria-label", props.names[color]),
                value: color
              })
              .children(
                h.span
                  .class(CLASSES.swatch)
                  .attr("data-color", color)
                  .style({ "--swatch-color": MARK_VARIABLE + color + ")" })
                  .attr("aria-hidden", "true")
              )
          )
        )
  })
}
