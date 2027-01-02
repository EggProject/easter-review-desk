import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { Component, View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"

export type ResizableOrientation = "horizontal" | "vertical"

export const ResizableEvents = UiSchema.TaggedEnum({
  Resized: { sizes: Schema.Array(Schema.Number) }
})

export type ResizableEvents = typeof ResizableEvents.Type

const PanelConfig = Schema.Struct({
  defaultSize: Schema.optional(Schema.Number),
  minSize: Schema.optional(Schema.Number),
  maxSize: Schema.optional(Schema.Number)
})

const ResizablePropsSchema = Schema.Struct({
  orientation: Schema.optional(
    Schema.Literals(["horizontal", "vertical"])
  ),
  panels: Schema.Array(PanelConfig),
  sizes: Schema.optional(Schema.Array(Schema.Number)),
  step: Schema.optional(Schema.Number),
  disabled: Schema.optional(Schema.Boolean)
})

export type ResizableProps = typeof ResizablePropsSchema.Type

const ResizableMessage = UiSchema.TaggedEnum({
  StartedDrag: {
    separator: Schema.Number,
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number
  },
  MovedDrag: {
    separator: Schema.Number,
    pointerId: Schema.Number,
    x: Schema.Number,
    y: Schema.Number
  },
  MeasuredDrag: {
    separator: Schema.Number,
    deltaPercent: Schema.Number,
    length: Schema.Number
  },
  EndedDrag: { pointerId: Schema.Number },
  PressedKey: { separator: Schema.Number, key: Schema.String }
})

type ResizableMessage = typeof ResizableMessage.Type

const ResizableModel = Schema.Struct({
  sizes: Schema.Array(Schema.Number),
  dragging: Schema.Number,
  pointer: Schema.Number,
  startX: Schema.Number,
  startY: Schema.Number,
  startSizes: Schema.Array(Schema.Number)
})

type ResizableModel = typeof ResizableModel.Type

type ResizableUpdate = Component.Update<
  ResizableModel,
  ResizableMessage,
  ResizableEvents,
  ResizableProps
>

const group = Html.ref("ResizablePanelGroup", "div")

const flag = (on: boolean): string | undefined => on ? "" : undefined

const clampNumber = (
  value: number,
  min: number,
  max: number
): number => Math.min(max, Math.max(min, value))

const exact = (value: number): number => Number(value.toFixed(6))

const formatNumber = (value: number): string =>
  String(Number(value.toFixed(3)))

const normalizeSizes = (
  values: ReadonlyArray<number>
): ReadonlyArray<number> => {
  const count = values.length
  if (count === 0) return []
  const clean = values.map((value) =>
    Number.isFinite(value) ? Math.max(0, value) : 0
  )
  const total = clean.reduce((sum, value) => sum + value, 0)
  if (total <= 0) return clean.map(() => exact(100 / count))
  if (count === 1) return [100]
  const scaled = clean.map((value) => exact((value / total) * 100))
  const prefix = scaled
    .slice(0, -1)
    .reduce((sum, value) => sum + value, 0)
  return [...scaled.slice(0, -1), exact(100 - prefix)]
}

const initialSizes = (
  props: ResizableProps
): ReadonlyArray<number> => {
  const count = props.panels.length
  if (count === 0) return []
  let specifiedTotal = 0
  let unspecified = 0
  const raw = props.panels.map((panel) => {
    const value = panel.defaultSize
    if (
      value !== undefined && Number.isFinite(value) && value > 0
    ) {
      specifiedTotal += value
      return value
    }
    unspecified += 1
    return undefined
  })
  const remaining = Math.max(0, 100 - specifiedTotal)
  const fallback = unspecified > 0 ? remaining / unspecified : 0
  return normalizeSizes(raw.map((value) => value ?? fallback))
}

const layoutOf = (
  props: ResizableProps,
  model: ResizableModel
): ReadonlyArray<number> => {
  const count = props.panels.length
  if (
    props.sizes !== undefined && props.sizes.length === count
  ) return normalizeSizes(props.sizes)
  if (model.sizes.length === count) return model.sizes
  return initialSizes(props)
}

const panelLimits = (
  props: ResizableProps,
  index: number
): { readonly min: number; readonly max: number } => {
  const panel = props.panels[index]
  const rawMin = panel?.minSize ?? 0
  const rawMax = panel?.maxSize ?? 100
  const min = Number.isFinite(rawMin)
    ? clampNumber(rawMin, 0, 100)
    : 0
  const max = Number.isFinite(rawMax)
    ? clampNumber(rawMax, 0, 100)
    : 100
  return min <= max ? { min, max } : { min: max, max: min }
}

interface ResizeBounds {
  readonly total: number
  readonly low: number
  readonly high: number
}

const boundsOf = (
  props: ResizableProps,
  sizes: ReadonlyArray<number>,
  separator: number
): ResizeBounds | undefined => {
  const left = sizes[separator]
  const right = sizes[separator + 1]
  if (left === undefined || right === undefined) return undefined
  const total = exact(left + right)
  const leftLimits = panelLimits(props, separator)
  const rightLimits = panelLimits(props, separator + 1)
  const low = Math.max(
    leftLimits.min,
    exact(total - rightLimits.max),
    0
  )
  const high = Math.min(
    leftLimits.max,
    exact(total - rightLimits.min),
    total
  )
  return { total, low: exact(low), high: exact(high) }
}

const resizePair = (
  props: ResizableProps,
  sizes: ReadonlyArray<number>,
  separator: number,
  nextLeft: number
): ReadonlyArray<number> | undefined => {
  const bounds = boundsOf(props, sizes, separator)
  const left = sizes[separator]
  const right = sizes[separator + 1]
  if (
    bounds === undefined || left === undefined ||
    right === undefined || bounds.low > bounds.high
  ) return undefined
  const movedLeft = exact(
    clampNumber(nextLeft, bounds.low, bounds.high)
  )
  const movedRight = exact(bounds.total - movedLeft)
  if (movedLeft === left && movedRight === right) {
    return undefined
  }
  return sizes.map((size, index) =>
    index === separator
      ? movedLeft
      : index === separator + 1
      ? movedRight
      : exact(size)
  )
}

const reportSizes = (
  $: ResizableUpdate,
  next: ReadonlyArray<number>
) => {
  const event = ResizableEvents.Resized({ sizes: next })
  return $.props.sizes !== undefined
    ? $.emit(event)
    : $.evolve({ sizes: [...next] }).emit(event)
}

const handlesKey = (
  orientation: ResizableOrientation,
  key: string
): boolean =>
  key === "Home" || key === "End" ||
  (orientation === "vertical"
    ? key === "ArrowUp" || key === "ArrowDown"
    : key === "ArrowLeft" || key === "ArrowRight")

const ResizableGroup = Html.component({
  name: "ResizablePanelGroup",
  props: ResizablePropsSchema,
  model: ResizableModel,
  message: ResizableMessage,
  events: ResizableEvents
}).make({
  init: ($) => ({
    sizes: [...initialSizes($.props)],
    dragging: -1,
    pointer: -1,
    startX: 0,
    startY: 0,
    startSizes: []
  }),
  update: {
    StartedDrag: ($, { separator, pointerId, x, y }) => {
      if (
        $.props.disabled === true || separator < 0 ||
        separator >= $.props.panels.length - 1
      ) return $.model
      return $.evolve({
        dragging: separator,
        pointer: pointerId,
        startX: x,
        startY: y,
        startSizes: [...layoutOf($.props, $.model)]
      })
    },
    MovedDrag: ($, { separator, pointerId, x, y }) => {
      if (
        $.props.disabled === true ||
        $.model.dragging !== separator ||
        $.model.pointer !== pointerId
      ) return $.model
      const vertical = $.props.orientation === "vertical"
      const delta = vertical
        ? y - $.model.startY
        : x - $.model.startX
      return $.run(
        HtmlCommand.measure(group, (box) => {
          if (Option.isNone(box)) {
            return ResizableMessage.MeasuredDrag({
              separator,
              deltaPercent: 0,
              length: 0
            })
          }
          const length = vertical
            ? box.value.height
            : box.value.width
          if (length <= 0) {
            return ResizableMessage.MeasuredDrag({
              separator,
              deltaPercent: 0,
              length: 0
            })
          }
          return ResizableMessage.MeasuredDrag({
            separator,
            deltaPercent: (delta / length) * 100,
            length
          })
        })
      )
    },
    MeasuredDrag: ($, { separator, deltaPercent, length }) => {
      if (
        $.props.disabled === true ||
        $.model.dragging !== separator || length <= 0 ||
        $.model.startSizes.length !== $.props.panels.length
      ) return $.model
      const left = $.model.startSizes[separator]
      if (left === undefined) return $.model
      const next = resizePair(
        $.props,
        $.model.startSizes,
        separator,
        left + deltaPercent
      )
      return next === undefined ? $.model : reportSizes($, next)
    },
    EndedDrag: ($, { pointerId }) =>
      $.model.pointer === pointerId
        ? $.evolve({
          dragging: -1,
          pointer: -1,
          startX: 0,
          startY: 0,
          startSizes: []
        })
        : $.model,
    PressedKey: ($, { separator, key }) => {
      if ($.props.disabled === true) return $.model
      const current = layoutOf($.props, $.model)
      const bounds = boundsOf($.props, current, separator)
      const left = current[separator]
      if (
        bounds === undefined || left === undefined ||
        bounds.low > bounds.high
      ) return $.model
      const increment = $.props.step ?? 5
      const direction = key === "ArrowRight" ||
          key === "ArrowDown"
        ? 1
        : key === "ArrowLeft" || key === "ArrowUp"
        ? -1
        : 0
      const target = key === "Home"
        ? bounds.low
        : key === "End"
        ? bounds.high
        : left + direction * increment
      const next = resizePair(
        $.props,
        current,
        separator,
        target
      )
      return next === undefined ? $.model : reportSizes($, next)
    }
  },
  parts: (p, model) => {
    const props = p.props
    const orientation = props.orientation ?? "horizontal"
    const sizes = layoutOf(props, model)
    const disabled = props.disabled === true
    const dragging = model.dragging >= 0 && !disabled
    return {
      sizes,
      orientation,
      disabled,
      root: p.part("div", (b) =>
        b
          .attrs({
            role: "group",
            "data-slot": "resizable-panel-group",
            "aria-orientation": orientation,
            "data-orientation": orientation,
            "data-dragging": flag(dragging),
            "data-disabled": flag(disabled)
          })
          .ref(group)),
      panel: p.part("div", (b, index: number) => {
        const size = sizes[index] ?? 0
        return b
          .attrs({
            "data-slot": "resizable-panel",
            "data-index": String(index),
            "data-size": formatNumber(size)
          })
          .style({
            flexGrow: formatNumber(size),
            flexBasis: "0%"
          })
      }),
      separator: p.part("div", (b, index: number) => {
        const bounds = boundsOf(props, sizes, index)
        const left = sizes[index] ?? 0
        return b
          .attrs({
            "data-slot": "resizable-handle",
            role: "separator",
            "aria-orientation": orientation === "horizontal"
              ? "vertical"
              : "horizontal",
            "aria-valuenow": formatNumber(left),
            "aria-valuemin": formatNumber(bounds?.low ?? 0),
            "aria-valuemax": formatNumber(bounds?.high ?? 100),
            "aria-disabled": disabled ? "true" : undefined,
            tabindex: disabled ? undefined : String(0)
          })
          .on(
            "keydown",
            ({ key }) =>
              disabled || !handlesKey(orientation, key)
                ? undefined
                : ResizableMessage.PressedKey({
                  separator: index,
                  key
                }),
            { preventDefault: true }
          )
          .on(
            "pointerdown",
            ({ pointerId, x, y }) =>
              disabled
                ? undefined
                : ResizableMessage.StartedDrag({
                  separator: index,
                  pointerId,
                  x,
                  y
                }),
            { capturePointer: true }
          )
          .on(
            "pointermove",
            ({ pointerId, x, y }) =>
              !disabled && model.dragging === index &&
                model.pointer === pointerId
                ? ResizableMessage.MovedDrag({
                  separator: index,
                  pointerId,
                  x,
                  y
                })
                : undefined
          )
          .on(
            "pointerup",
            ({ pointerId }) =>
              ResizableMessage.EndedDrag({ pointerId })
          )
          .on(
            "pointercancel",
            ({ pointerId }) =>
              ResizableMessage.EndedDrag({ pointerId })
          )
      })
    }
  }
})

export interface ResizablePanel<Msg, R = never> {
  readonly content: View.Input<Msg, R>
  readonly defaultSize?: number | undefined
  readonly minSize?: number | undefined
  readonly maxSize?: number | undefined
}

export const Resizable = <Msg, R = never>(
  h: Html.H<Msg>,
  options: {
    readonly panels: ReadonlyArray<ResizablePanel<Msg, R>>
    readonly orientation?: ResizableOrientation | undefined
    readonly sizes?: ReadonlyArray<number> | undefined
    readonly step?: number | undefined
    readonly disabled?: boolean | undefined
    readonly withHandle?: boolean | undefined
    readonly handleLabel?: string | undefined
    readonly class?: string | undefined
    readonly onEmit?:
      | View.Child.Options<
        ResizableProps,
        ResizableEvents,
        NoInfer<Msg>
      >["onEmit"]
      | undefined
  }
) => {
  const panels = options.panels.map((panel) => ({
    ...(panel.defaultSize !== undefined
      ? { defaultSize: panel.defaultSize }
      : {}),
    ...(panel.minSize !== undefined
      ? { minSize: panel.minSize }
      : {}),
    ...(panel.maxSize !== undefined
      ? { maxSize: panel.maxSize }
      : {})
  }))
  const props: ResizableProps = {
    panels,
    ...(options.orientation !== undefined
      ? { orientation: options.orientation }
      : {}),
    ...(options.sizes !== undefined
      ? { sizes: options.sizes }
      : {}),
    ...(options.step !== undefined
      ? { step: options.step }
      : {}),
    ...(options.disabled !== undefined
      ? { disabled: options.disabled }
      : {})
  }
  return ResizableGroup(h, {
    props,
    onEmit: options.onEmit,
    view: (parts) =>
      parts
        .root(
          h.div.class(
            options.class,
            "review-desk-resizable-panel-group"
          )
        )
        .children(
          parts.sizes.flatMap((_size, index) => {
            const panel = parts
              .panel(
                h.div.class("review-desk-resizable-panel"),
                index
              )
              .children(options.panels[index]?.content)
            if (index >= parts.sizes.length - 1) return [panel]
            const handle = parts
              .separator(
                h.div
                  .class("review-desk-resizable-handle")
                  .attr("aria-label", options.handleLabel),
                index
              )
              .children(
                options.withHandle === true
                  ? h.div
                    .class(
                      "review-desk-resizable-handle-bar"
                    )
                    .attr("aria-hidden", "true")
                  : undefined
              )
            return [panel, handle]
          })
        )
  })
}
