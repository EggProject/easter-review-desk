import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"

const CompareSliderProps = Schema.Struct({
  value: Schema.optional(Schema.Number),
  defaultValue: Schema.optional(Schema.Number),
  step: Schema.optional(Schema.Number),
  interaction: Schema.optional(Schema.Literals(["drag", "hover"])),
  orientation: Schema.optional(Schema.Literals(["horizontal", "vertical"])),
  label: Schema.optional(Schema.String),
  beforeLabel: Schema.optional(Schema.String),
  afterLabel: Schema.optional(Schema.String),
  class: Schema.optional(Schema.String),
  style: Schema.optional(Schema.String)
})

export type CompareSliderProps = typeof CompareSliderProps.Type

const Messages = UiSchema.TaggedEnum({
  KeyValue: { value: Schema.Number },
  Started: { pointerId: Schema.Number },
  Released: { pointerId: Schema.Number },
  Moved: { x: Schema.Number, y: Schema.Number },
  Measured: { value: Schema.Number },
  Unavailable: {},
})

export const CompareSliderEvents = UiSchema.TaggedEnum({
  ValueChanged: { value: Schema.Number },
})

type Orientation = "horizontal" | "vertical"
type Side = "before" | "after"
type CompareSliderLayerOptions = { readonly value: number, readonly orientation?: Orientation }
type CompareSliderLabelOptions = { readonly side?: Side }
type CompareSliderHandleOptions = { readonly interaction?: "hover" | "drag", readonly orientation?: Orientation }

const control = Html.ref("CompareSliderControl", "div")
const clamp = (value: number) => Number.isNaN(value) ? 0 : Math.min(100, Math.max(0, value))

function layerClipPath(side: Side, value: number, orientation: Orientation) {
  const offset = String(clamp(value)) + "%"
  const remaining = String(100 - clamp(value)) + "%"
  const inset = orientation === "vertical"
    ? (side === "before" ? [offset, 0, 0, 0] : [0, 0, remaining, 0])
    : (side === "before" ? [0, 0, 0, offset] : [0, remaining, 0, 0])
  return "inset(" + inset.join(" ") + ")"
}

type ChevronDirection = "up" | "down" | "left" | "right"

const chevronPaths: Readonly<Record<ChevronDirection, string>> = {
  up: "m18 15-6-6-6 6",
  down: "m6 9 6 6 6-6",
  left: "m15 18-6-6 6-6",
  right: "m9 18 6-6-6-6"
}

const Chevron = <Message>(
  h: Html.Tags<Message>,
  direction: ChevronDirection
) =>
  h.svg
    .class("review-desk-compare-slider-icon")
    .attr("aria-hidden", "true")
    .attr("viewBox", "0 0 24 24")
    .attr("width", String(24))
    .attr("height", String(24))
    .attr("fill", "none")
    .attr("stroke", "currentColor")
    .attr("stroke-width", String(2))
    .children(h.path.attr("d", chevronPaths[direction]))

export const CompareSliderBefore = <Message>(
  h: Html.Tags<Message>,
  options: CompareSliderLayerOptions
) => {
  const orientation = options.orientation ?? "horizontal"
  return h.div
    .class("review-desk-compare-slider-layer")
    .attr("data-slot", "compare-slider-before")
    .attr("data-orientation", orientation)
    .attr("role", "img")
    .attr("aria-hidden", "true")
    .style({
      clipPath: layerClipPath("before", options.value, orientation)
    })
}

export const CompareSliderAfter = <Message>(
  h: Html.Tags<Message>,
  options: CompareSliderLayerOptions
) => {
  const orientation = options.orientation ?? "horizontal"
  return h.div
    .class("review-desk-compare-slider-layer")
    .attr("data-slot", "compare-slider-after")
    .attr("data-orientation", orientation)
    .attr("role", "img")
    .attr("aria-hidden", "true")
    .style({
      clipPath: layerClipPath("after", options.value, orientation)
    })
}

export const CompareSliderLabel = <Message>(
  h: Html.Tags<Message>,
  options: CompareSliderLabelOptions = {}
) =>
  h.div
    .class("review-desk-compare-slider-label")
    .attr("data-slot", "compare-slider-label")
    .attr("data-side", options.side)

export const CompareSliderHandle = <Message>(
  h: Html.Tags<Message>,
  options: CompareSliderHandleOptions = {}
) => {
  const interaction = options.interaction ?? "drag"
  const orientation = options.orientation ?? "horizontal"
  return h.div
    .class(
      "review-desk-compare-slider-handle",
      interaction === "drag" && "review-desk-compare-slider-handle-drag"
    )
    .attr("data-slot", "compare-slider-handle")
    .attr("data-orientation", orientation)
    .children(
      h.div
        .class("review-desk-compare-slider-handle-bar")
        .attr("aria-hidden", "true"),
      interaction === "drag"
        ? h.div
          .class("review-desk-compare-slider-grip")
          .attr("aria-hidden", "true")
          .children(
            h.div
              .class("review-desk-compare-slider-grip-icons")
              .children(
                orientation === "vertical"
                  ? Chevron(h, "up")
                  : Chevron(h, "left"),
                orientation === "vertical"
                  ? Chevron(h, "down")
                  : Chevron(h, "right")
              )
          )
        : undefined
    )
}

function keyValue(props: CompareSliderProps, value: number, key: string, shift: boolean) {
  if (key === "Home") return Messages.KeyValue({ value: 0 })
  if (key === "End") return Messages.KeyValue({ value: 100 })
  const page = key === "PageUp" || key === "PageDown"
  if (!page && !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return undefined
  const decrease = key === "PageUp" || key === (props.orientation === "vertical" ? "ArrowUp" : "ArrowLeft")
  const step = props.step !== undefined && Number.isFinite(props.step) && props.step > 0 ? props.step : 1
  const delta = step * (page || shift ? 10 : 1) * (decrease ? -1 : 1)
  return Messages.KeyValue({ value: value + delta })
}

// Desk compares a continuous image coordinate from the top or left. Its
// keyboard step never rounds a measured coordinate or a parent value.
export const CompareSlider = Html.component({
  name: "CompareSlider",
  props: CompareSliderProps,
  model: Schema.Struct({ value: Schema.Number, pointer: Schema.NullOr(Schema.Number) }),
  message: Messages,
  events: CompareSliderEvents,
  slots: ["before", "after", "handle"],
}).make({
  init: ($) => ({ value: clamp($.props.value ?? $.props.defaultValue ?? 50), pointer: null }),
  update: ($, message) => {
    switch (message._tag) {
      case "Started":
        return $.evolve({ pointer: message.pointerId })
      case "Released":
        return $.model.pointer === message.pointerId ? $.evolve({ pointer: null }) : $.model
      case "Moved": {
        const vertical = $.props.orientation === "vertical"
        return $.run(HtmlCommand.measure(control, box => {
          if (Option.isNone(box)) return Messages.Unavailable()
          const { left, top, width, height } = box.value
          const size = vertical ? height : width
          if (size <= 0) return Messages.Unavailable()
          const offset = vertical ? message.y - top : message.x - left
          return Messages.Measured({ value: offset / size * 100 })
        }))
      }
      case "Unavailable":
        return $.model
      case "KeyValue":
      case "Measured": {
        const value = clamp(message.value)
        if (value === clamp($.props.value ?? $.model.value)) return $.model
        const event = CompareSliderEvents.ValueChanged({ value })
        return $.props.value === undefined ? $.evolve({ value }).emit(event) : $.emit(event)
      }
    }
  },
  view: (h, model) => {
    const orientation = h.props.orientation ?? "horizontal"
    const interaction = h.props.interaction ?? "drag"
    const value = clamp(h.props.value ?? model.value)
    const release = ({ pointerId }: Html.PointerPayload) => Messages.Released({ pointerId })
    return h.div
      .class("review-desk-compare-slider", h.props.class)
      .attr("style", h.props.style)
      .attr("data-slot", "compare-slider")
      .attr("data-orientation", orientation)
      .attr("role", "slider")
      .attr("tabindex", String(0))
      .attr("aria-label", h.props.label)
      .attr("aria-orientation", orientation)
      .attr("aria-valuemin", String(0))
      .attr("aria-valuemax", String(100))
      .attr("aria-valuenow", String(value))
      .ref(control)
      .on("keydown", ({ key, shift }) => keyValue(h.props, value, key, shift), { preventDefault: true })
      .on("pointerdown", ({ pointerId }) =>
        interaction === "drag" ? Messages.Started({ pointerId }) : undefined, { capturePointer: true })
      .on("pointermove", ({ pointerId, x, y }) =>
        interaction === "hover" || pointerId === model.pointer ? Messages.Moved({ x, y }) : undefined)
      .on("pointerup", release)
      .on("pointercancel", release)
      .children(
        CompareSliderAfter(h, { value, orientation }).children(h.slots.after),
        CompareSliderBefore(h, { value, orientation }).children(h.slots.before),
        h.props.beforeLabel !== undefined && CompareSliderLabel(h, { side: "before" }).children(h.props.beforeLabel),
        h.props.afterLabel !== undefined && CompareSliderLabel(h, { side: "after" }).children(h.props.afterLabel),
        CompareSliderHandle(h, { orientation, interaction })
          .style({ "--slider-thumb-position": String(value) + "%" })
          // A control supplied in this slot owns its press and the ensuing click.
          .children(h.span.on("pointerdown", () => undefined).children(h.slots.handle)),
      )
  },
})
