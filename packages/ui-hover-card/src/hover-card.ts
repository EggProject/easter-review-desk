import { Schema } from "effect"
import { View } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  PreviewCard as KitPreviewCard,
  PreviewCardEvents as KitPreviewCardEvents,
  PreviewCardProps as KitPreviewCardProps
} from "effect/ui/kit"

export const HoverCardProps = KitPreviewCardProps

export type HoverCardProps = typeof KitPreviewCardProps.Type

export const HoverCardEvents = KitPreviewCardEvents

export type HoverCardEvents = typeof KitPreviewCardEvents.Type

type DivElement<Msg, R> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"div">,
  HTMLDivElement,
  "div"
>

type AnchorElement<Msg, R> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"a">,
  HTMLAnchorElement,
  "a"
>

/**
 * The shared hover card of the web application and the Chrome extension. It
 * wraps the headless `PreviewCard` of `effect/ui/kit`, adds the original data
 * slots, styles and positioning defaults, and leaves open state and content
 * with the caller.
 */
export const HoverCard = Html.component({
  name: "HoverCard",
  props: HoverCardProps,
  model: Schema.Null,
  message: HoverCardEvents,
  events: HoverCardEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  parts: (p) => {
    const props: HoverCardProps = {
      ...p.props,
      align: p.props.align ?? "center",
      alignOffset: p.props.alignOffset ?? 4,
      side: p.props.side ?? "bottom",
      sideOffset: p.props.sideOffset ?? 4
    }
    return p.child(KitPreviewCard, {
      props,
      onEmit: {
        RequestedOpen: (event) => event,
        RequestedClose: (event) => event,
        Settled: (event) => event
      },
      parts: (previewCard) => {
        const triggerStyle = p.part("a", (b) =>
          b
            .class("review-desk-hover-card-trigger")
            .attr("data-slot", "hover-card-trigger")
        )
        const trigger = View.wrapPart(
          previewCard.trigger,
          <Msg, R>(options: {
            readonly element: AnchorElement<Msg, R>
            readonly delay?: number | undefined
            readonly closeDelay?: number | undefined
          }): AnchorElement<Msg, R> =>
            triggerStyle(previewCard.trigger(options))
        )

        const portal = p.part(previewCard.portal, (b) =>
          b.attr("data-slot", "hover-card-portal")
        )

        const positionerStyle = p.part("div", (b) =>
          b.class("review-desk-hover-card-positioner")
        )
        const positioner = View.wrapPart(
          previewCard.positioner,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            positionerStyle(previewCard.positioner(element))
        )

        const contentStyle = p.part("div", (b) =>
          b
            .class("review-desk-hover-card-content")
            .attr("data-slot", "hover-card-content")
        )
        const popup = View.wrapPart(
          previewCard.popup,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            contentStyle(previewCard.popup(element))
        )

        return {
          ...previewCard,
          trigger,
          portal,
          positioner,
          popup
        }
      }
    })
  }
})
