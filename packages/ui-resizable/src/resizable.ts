import { Option, Schema } from "effect"
import { Mount, UiSchema } from "effect/ui"
import type { Component, View } from "effect/ui"
import { Html, HtmlCommand, HtmlMount } from "effect/ui/html"

export type ResizableOrientation = "horizontal" | "vertical"

export const ResizableEvents = UiSchema.TaggedEnum({
  Resized: { sizes: Schema.Array(Schema.Number) }
})

export type ResizableEvents = typeof ResizableEvents.Type

const PanelConfig = Schema.Struct({
  defaultSize: Schema.optional(Schema.Number),
  minSize: Schema.optional(Schema.Number),
  minSizePx: Schema.optional(Schema.Number),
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
    dragId: Schema.Number,
    separator: Schema.Number,
    groupLength: Schema.Number
  },
  MeasuredGroup: { width: Schema.Number, height: Schema.Number },
  EndedDrag: { pointerId: Schema.Number, x: Schema.Number, y: Schema.Number },
  CancelledDrag: { pointerId: Schema.Number },
  PressedKey: { separator: Schema.Number, key: Schema.String }
})

type ResizableMessage = typeof ResizableMessage.Type

const ResizableModel = Schema.Struct({
  sizes: Schema.Array(Schema.Number),
  dragging: Schema.Number,
  pointer: Schema.Number,
  startX: Schema.Number,
  startY: Schema.Number,
  startSizes: Schema.Array(Schema.Number),
  dragX: Schema.Number,
  dragY: Schema.Number,
  groupLength: Schema.Number,
  dragId: Schema.Number,
  measuredWidth: Schema.Number,
  measuredHeight: Schema.Number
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

const sameSizes = (
  left: ReadonlyArray<number>,
  right: ReadonlyArray<number>
): boolean =>
  left.length === right.length &&
  left.every((size, index) => size === right[index])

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

const pixelMinimumOf = (
  panel: ResizableProps["panels"][number] | undefined
): number => {
  const value = panel?.minSizePx
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : 0
}

const needsMeasurement = (props: ResizableProps): boolean =>
  props.panels.some((panel) => pixelMinimumOf(panel) > 0)

const measuredLengthOf = (
  props: ResizableProps,
  model: ResizableModel
): number => {
  const length = props.orientation === "vertical"
    ? model.measuredHeight
    : model.measuredWidth
  return Number.isFinite(length) && length > 0 ? length : 0
}

const panelLimits = (
  props: ResizableProps,
  index: number,
  groupLength: number
): { readonly min: number; readonly max: number } => {
  const panel = props.panels[index]
  const rawMin = panel?.minSize ?? 0
  const rawMax = panel?.maxSize ?? 100
  const percentageMin = Number.isFinite(rawMin)
    ? clampNumber(rawMin, 0, 100)
    : 0
  const percentageMax = Number.isFinite(rawMax)
    ? clampNumber(rawMax, 0, 100)
    : 100
  const min = percentageMin <= percentageMax
    ? percentageMin
    : percentageMax
  const max = percentageMin <= percentageMax
    ? percentageMax
    : percentageMin
  const pixelMinimum = pixelMinimumOf(panel)
  const pixelMin = pixelMinimum > 0 && Number.isFinite(groupLength) &&
      groupLength > 0
    ? exact(clampNumber(pixelMinimum / groupLength * 100, 0, 100))
    : 0
  return { min: Math.max(min, pixelMin), max }
}

const constrainInitialSizes = (
  props: ResizableProps,
  desired: ReadonlyArray<number>,
  groupLength: number
): ReadonlyArray<number> => {
  const count = desired.length
  if (count === 0) return []
  const limits = desired.map((_, index) =>
    panelLimits(props, index, groupLength)
  )
  const sizes = desired.slice()
  for (let pass = 0; pass <= count; pass += 1) {
    let total = 0
    for (let index = 0; index < count; index += 1) {
      const limit = limits[index]
      const size = clampNumber(
        sizes[index] ?? 0,
        limit?.min ?? 0,
        limit?.max ?? 100
      )
      sizes[index] = size
      total += size
    }
    const difference = exact(100 - total)
    if (difference === 0) break
    const eligible: Array<number> = []
    let weightTotal = 0
    for (let index = 0; index < count; index += 1) {
      const limit = limits[index]
      const size = sizes[index] ?? 0
      if (
        (difference > 0 && size < (limit?.max ?? 100)) ||
        (difference < 0 && size > (limit?.min ?? 0))
      ) {
        eligible.push(index)
        weightTotal += size
      }
    }
    if (eligible.length === 0) break
    let remaining = difference
    for (let position = 0; position < eligible.length; position += 1) {
      const index = eligible[position]
      if (index === undefined) continue
      const size = sizes[index] ?? 0
      const last = position === eligible.length - 1
      const share = last
        ? remaining
        : weightTotal > 0
        ? exact(difference * (size / weightTotal))
        : exact(difference / eligible.length)
      sizes[index] = exact(size + share)
      if (!last) remaining = exact(remaining - share)
    }
  }
  return sizes.map((value, index) => {
    const limit = limits[index]
    return exact(
      clampNumber(
        value,
        limit?.min ?? 0,
        limit?.max ?? 100
      )
    )
  })
}

const initialSizes = (
  props: ResizableProps,
  groupLength: number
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
  return constrainInitialSizes(
    props,
    normalizeSizes(raw.map((value) => value ?? fallback)),
    groupLength
  )
}

const layoutOf = (
  props: ResizableProps,
  model: ResizableModel,
  groupLength: number = measuredLengthOf(props, model)
): ReadonlyArray<number> => {
  const count = props.panels.length
  if (
    props.sizes !== undefined && props.sizes.length === count
  ) return normalizeSizes(props.sizes)
  if (model.sizes.length === count) {
    return constrainInitialSizes(props, model.sizes, groupLength)
  }
  return initialSizes(props, groupLength)
}

interface ResizeBounds {
  readonly total: number
  readonly low: number
  readonly high: number
}

const boundsOf = (
  props: ResizableProps,
  sizes: ReadonlyArray<number>,
  separator: number,
  groupLength: number
): ResizeBounds | undefined => {
  const left = sizes[separator]
  const right = sizes[separator + 1]
  if (left === undefined || right === undefined) return undefined
  const total = exact(left + right)
  const leftLimits = panelLimits(props, separator, groupLength)
  const rightLimits = panelLimits(props, separator + 1, groupLength)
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
  nextLeft: number,
  groupLength: number
): ReadonlyArray<number> | undefined => {
  const bounds = boundsOf(props, sizes, separator, groupLength)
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
  return sizes.map((size, index) =>
    index === separator
      ? movedLeft
      : index === separator + 1
      ? movedRight
      : exact(size)
  )
}

interface DragChanges {
  readonly dragging?: number
  readonly pointer?: number
  readonly startX?: number
  readonly startY?: number
  readonly dragX?: number
  readonly dragY?: number
  readonly startSizes?: Array<number>
  readonly groupLength?: number
}

const clearedDrag = (): DragChanges => ({
  dragging: -1,
  pointer: -1,
  startX: 0,
  startY: 0,
  dragX: 0,
  dragY: 0,
  startSizes: [],
  groupLength: 0
})

const reportSizes = (
  $: ResizableUpdate,
  next: ReadonlyArray<number>,
  changes?: DragChanges
) => {
  const event = ResizableEvents.Resized({ sizes: next })
  if ($.props.sizes !== undefined) {
    return changes === undefined
      ? $.emit(event)
      : $.evolve(changes).emit(event)
  }
  return $.evolve(
    changes === undefined
      ? { sizes: [...next] }
      : { sizes: [...next], ...changes }
  ).emit(event)
}

const resizeFromPointer = (
  $: ResizableUpdate,
  separator: number,
  x: number,
  y: number,
  groupLength: number,
  changes: DragChanges
) => {
  const { startSizes, startX, startY } = $.model
  const left = startSizes[separator]
  if (left === undefined || startSizes.length !== $.props.panels.length) return $.evolve(changes)
  const delta = $.props.orientation === "vertical" ? y - startY : x - startX
  const next = resizePair(
    $.props,
    startSizes,
    separator,
    left + delta / groupLength * 100,
    groupLength
  )
  if (
    next === undefined ||
    sameSizes(next, layoutOf($.props, $.model, groupLength))
  ) return $.evolve(changes)
  return reportSizes($, next, changes)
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
    sizes: [...initialSizes($.props, 0)],
    dragging: -1,
    pointer: -1,
    startX: 0,
    startY: 0,
    startSizes: [],
    dragX: 0,
    dragY: 0,
    groupLength: 0,
    dragId: 0,
    measuredWidth: 0,
    measuredHeight: 0
  }),
  update: {
    StartedDrag: ($, { separator, pointerId, x, y }) => {
      if (
        $.props.disabled === true || separator < 0 ||
        separator >= $.props.panels.length - 1
      ) return $.model
      const dragId = $.model.dragId + 1
      const vertical = $.props.orientation === "vertical"
      return $.evolve({
        dragging: separator,
        pointer: pointerId,
        startX: x,
        startY: y,
        startSizes: [...layoutOf($.props, $.model)],
        dragX: x,
        dragY: y,
        groupLength: 0,
        dragId
      }).run(
        HtmlCommand.measure(group, (box) => {
          const measuredLength = Option.isNone(box)
            ? 0
            : vertical
            ? box.value.height
            : box.value.width
          return ResizableMessage.MeasuredDrag({
            dragId,
            separator,
            groupLength: measuredLength > 0 ? measuredLength : 0
          })
        })
      )
    },
    MovedDrag: ($, { separator, pointerId, x, y }) => {
      if (
        $.props.disabled === true ||
        $.model.dragging !== separator ||
        $.model.pointer !== pointerId
      ) return $.model
      if ($.model.groupLength <= 0) return $.model
      return resizeFromPointer($, separator, x, y, $.model.groupLength, {})
    },
    MeasuredDrag: ($, { dragId, separator, groupLength }) => {
      if ($.model.dragId !== dragId || $.model.startSizes.length === 0) return $.model
      if (groupLength <= 0 || $.props.disabled === true) return $.evolve(clearedDrag())
      if ($.model.dragging !== -1) return $.evolve({ groupLength })
      return resizeFromPointer($, separator, $.model.dragX, $.model.dragY, groupLength, clearedDrag())
    },
    MeasuredGroup: ($, { width, height }) => {
      const measuredWidth = Number.isFinite(width) && width > 0 ? width : 0
      const measuredHeight = Number.isFinite(height) && height > 0
        ? height
        : 0
      if (
        $.model.measuredWidth === measuredWidth &&
        $.model.measuredHeight === measuredHeight
      ) return $.model
      return $.evolve({ measuredWidth, measuredHeight })
    },
    EndedDrag: ($, { pointerId, x, y }) => {
      if ($.model.pointer !== pointerId) return $.model
      if ($.props.disabled === true) return $.evolve(clearedDrag())
      // The final coordinates can arrive before the first measurement.
      if ($.model.groupLength <= 0) {
        return $.evolve({ dragging: -1, pointer: -1, dragX: x, dragY: y })
      }
      return resizeFromPointer($, $.model.dragging, x, y, $.model.groupLength, clearedDrag())
    },
    CancelledDrag: ($, { pointerId }) =>
      $.model.pointer === pointerId ? $.evolve(clearedDrag()) : $.model,
    PressedKey: ($, { separator, key }) => {
      if ($.props.disabled === true) return $.model
      const groupLength = measuredLengthOf($.props, $.model)
      const current = layoutOf($.props, $.model, groupLength)
      const bounds = boundsOf($.props, current, separator, groupLength)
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
        target,
        groupLength
      )
      if (next === undefined || sameSizes(next, current)) {
        return $.model
      }
      return reportSizes($, next)
    }
  },
  parts: (p, model) => {
    const props = p.props
    const orientation = props.orientation ?? "horizontal"
    const groupLength = measuredLengthOf(props, model)
    const sizes = layoutOf(props, model, groupLength)
    const disabled = props.disabled === true
    const dragging = model.dragging >= 0 && !disabled
    const measurementMount = needsMeasurement(props)
      ? HtmlMount.Size().pipe(
        Mount.map(({ width, height }) =>
          ResizableMessage.MeasuredGroup({ width, height })
        )
      )
      : undefined
    return {
      sizes,
      orientation,
      disabled,
      root: p.part("div", (b) => {
        const element = b
          .attrs({
            role: "group",
            "data-slot": "resizable-panel-group",
            "aria-orientation": orientation,
            "data-orientation": orientation,
            "data-dragging": flag(dragging),
            "data-disabled": flag(disabled)
          })
          .ref(group)
        return measurementMount === undefined
          ? element
          : element.onMount(measurementMount)
      }),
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
        const bounds = boundsOf(props, sizes, index, groupLength)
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
            ({ pointerId, x, y, button, pointerType }) =>
              disabled ||
                (pointerType === "mouse" && button !== 0)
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
            ({ pointerId, x, y }) =>
              ResizableMessage.EndedDrag({ pointerId, x, y })
          )
          .on(
            "pointercancel",
            ({ pointerId }) =>
              ResizableMessage.CancelledDrag({ pointerId })
          )
      })
    }
  }
})

export interface ResizablePanel<Msg, R = never> {
  readonly content: View.Input<Msg, R>
  readonly defaultSize?: number | undefined
  readonly minSize?: number | undefined
  readonly minSizePx?: number | undefined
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
    ...(panel.minSizePx !== undefined
      ? { minSizePx: panel.minSizePx }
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
