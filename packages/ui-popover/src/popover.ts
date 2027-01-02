import { Schema } from "effect"
import { View } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  Popover as KitPopover,
  PopoverEvents as KitPopoverEvents,
  PopoverProps as KitPopoverProps
} from "effect/ui/kit"

export const PopoverProps = KitPopoverProps

export type PopoverProps = typeof KitPopoverProps.Type

export const PopoverEvents = KitPopoverEvents

export type PopoverEvents = typeof KitPopoverEvents.Type

type DivElement<Msg, R> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"div">,
  HTMLDivElement,
  "div"
>

type ButtonElement<Msg, R> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"button">,
  HTMLButtonElement,
  "button"
>

/**
 * The shared popover of the web application and the Chrome extension. It
 * wraps the headless `Popover` of `effect/ui/kit`, adds the original data
 * slots, styles and positioning defaults, and leaves open state and content
 * with the caller.
 */
export const Popover = Html.component({
  name: "Popover",
  props: PopoverProps,
  model: Schema.Null,
  message: PopoverEvents,
  events: PopoverEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  parts: (p) => {
    const props: PopoverProps = {
      ...p.props,
      align: p.props.align ?? "center",
      alignOffset: p.props.alignOffset ?? 0,
      side: p.props.side ?? "bottom",
      sideOffset: p.props.sideOffset ?? 4
    }
    return p.child(KitPopover, {
      props,
      onEmit: {
        RequestedOpen: (event) => event,
        RequestedClose: (event) => event,
        Settled: (event) => event
      },
      parts: (popover) => {
        const triggerStyle = p.part("button", (b) =>
          b
            .class("review-desk-popover-trigger")
            .attr("data-slot", "popover-trigger")
        )
        const trigger = View.wrapPart(
          popover.trigger,
          <Msg, R>(options: {
            readonly element: ButtonElement<Msg, R>
            readonly openOnHover?: boolean | undefined
            readonly delay?: number | undefined
            readonly closeDelay?: number | undefined
            readonly disabled?: boolean | undefined
          }): ButtonElement<Msg, R> => triggerStyle(popover.trigger(options))
        )

        const positionerStyle = p.part("div", (b) =>
          b.class("review-desk-popover-positioner")
        )
        const positioner = View.wrapPart(
          popover.positioner,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            positionerStyle(popover.positioner(element))
        )

        const contentStyle = p.part("div", (b) =>
          b
            .class("review-desk-popover-content")
            .attr("data-slot", "popover-content")
        )
        const popup = View.wrapPart(
          popover.popup,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            contentStyle(popover.popup(element))
        )

        const title = p.part(popover.title, (b) =>
          b
            .class("review-desk-popover-title")
            .attr("data-slot", "popover-title")
        )

        const description = p.part(popover.description, (b) =>
          b
            .class("review-desk-popover-description")
            .attr("data-slot", "popover-description")
        )

        return {
          ...popover,
          trigger,
          positioner,
          popup,
          title,
          description
        }
      }
    })
  }
})

/**
 * The heading column inside a popover. It is a static view helper; the
 * caller supplies the title and description parts inside it.
 */
export const PopoverHeader = <Msg>(h: Html.H<Msg>) =>
  h.div
    .class("review-desk-popover-header")
    .attr("data-slot", "popover-header")
