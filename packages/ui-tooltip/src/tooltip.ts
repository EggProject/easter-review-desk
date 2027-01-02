import { Schema } from "effect"
import type { View } from "effect/ui"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  Positioning,
  Tooltip as KitTooltip,
  TooltipProvider as KitTooltipProvider
} from "effect/ui/kit"
import type { TooltipProps as KitTooltipProps } from "effect/ui/kit"

export const TooltipProps = Schema.Struct({
  ...Positioning.PositionerFields,
  triggerId: Schema.optional(Schema.NullOr(Schema.String)),
  disabled: Schema.optional(Schema.Boolean),
  delay: Schema.optional(Schema.Number),
  closeDelay: Schema.optional(Schema.Number),
  openOnFocus: Schema.optional(Schema.Boolean),
  keepOpenWhenFocused: Schema.optional(Schema.Boolean),
  closeOnClick: Schema.optional(Schema.Boolean),
  disableHoverablePopup: Schema.optional(Schema.Boolean),
  describesTrigger: Schema.optional(Schema.Boolean)
})

export type TooltipProps = typeof TooltipProps.Type

export const TooltipEvents = UiSchema.TaggedEnum({
  Opened: { triggerId: Schema.NullOr(Schema.String) },
  Closed: {}
})

export type TooltipEvents = typeof TooltipEvents.Type

const TooltipMessage = UiSchema.TaggedEnum({
  ChangedHover: { hovered: Schema.Boolean },
  RequestedOpenTooltip: { triggerId: Schema.NullOr(Schema.String) },
  RequestedCloseTooltip: {}
})

const TooltipModel = Schema.Struct({
  open: Schema.Boolean,
  hovered: Schema.Boolean
})

export const Tooltip = Html.component({
  name: "Tooltip",
  props: TooltipProps,
  model: TooltipModel,
  message: TooltipMessage,
  events: TooltipEvents
}).make({
  init: () => ({ open: false, hovered: false }),
  update: {
    ChangedHover: ($, { hovered }) => $.evolve({ hovered }),
    RequestedOpenTooltip: ($, { triggerId }) =>
      $.model.open || ($.props.openOnFocus === false && !$.model.hovered)
        ? $.model
        : $.evolve({ open: true }).emit(TooltipEvents.Opened({ triggerId })),
    RequestedCloseTooltip: ($) =>
      $.model.open
        ? $.evolve({ open: false }).emit(TooltipEvents.Closed())
        : $.model
  },
  onPropsChange: (props, previous) =>
    props.disabled === true && previous.disabled !== true
      ? TooltipMessage.RequestedCloseTooltip()
      : undefined,
  parts: (p, model) => {
    const props = p.props
    const kitProps: KitTooltipProps = {
      ...props,
      open: model.open,
      ...(props.openOnFocus === false ? { keepOpenWhenFocused: false } : {}),
      delay: props.delay ?? 0,
      closeDelay: props.closeDelay ?? 0,
      describesTrigger: props.describesTrigger ?? true,
      side: props.side ?? "top",
      align: props.align ?? "center",
      sideOffset: props.sideOffset ?? 4,
      alignOffset: props.alignOffset ?? 0
    }
    return p.child(KitTooltip, {
      props: kitProps,
      onEmit: {
        RequestedOpen: ({ triggerId }) =>
          TooltipMessage.RequestedOpenTooltip({ triggerId }),
        RequestedClose: () => TooltipMessage.RequestedCloseTooltip()
      },
      parts: (tooltip) => ({
        ...tooltip,
        trigger: p.part(tooltip.trigger, (b) => {
          const trigger = b.class("review-desk-tooltip-trigger").attr("data-slot", "tooltip-trigger")
          // The kit reports the trigger id for both hover and keyboard focus.
          if (props.openOnFocus !== false) return trigger
          return trigger
            .on("pointerenter", ({ pointerType }) => TooltipMessage.ChangedHover({ hovered: pointerType !== "touch" }))
            .on("pointerleave", TooltipMessage.ChangedHover({ hovered: false }))
        }),
        positioner: p.part(tooltip.positioner, (b) =>
          b.class("review-desk-tooltip-positioner").attr(
            "data-slot",
            "tooltip-positioner"
          )),
        popup: p.part(tooltip.popup, (b) =>
          b.class("review-desk-tooltip-content").attr(
            "data-slot",
            "tooltip-content"
          )),
        arrow: p.part(tooltip.arrow, (b) =>
          b.class("review-desk-tooltip-arrow").attr(
            "data-slot",
            "tooltip-arrow"
          ))
      })
    })
  }
})

export const TooltipProvider = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly timeout?: number | undefined
    readonly children: C
  }
) =>
  KitTooltipProvider(h, {
    props: options.timeout === undefined ? {} : { timeout: options.timeout },
    view: () =>
      h.div
        .class("review-desk-tooltip-provider")
        .attr("data-slot", "tooltip-provider")
        .children(options.children)
  })
