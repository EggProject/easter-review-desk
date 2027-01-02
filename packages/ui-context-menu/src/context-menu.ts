import { Schema } from "effect"
import { UiSchema, View } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  ContextMenuProps as KitContextMenuProps,
  Menu,
  MenuChangeReason,
  MenuHighlightReason
} from "effect/ui/kit"
import type { MenuProps } from "effect/ui/kit"

type DivElement<Msg, R = never> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"div">,
  HTMLDivElement,
  "div"
>

type ItemVariant = "default" | "destructive"

interface ItemOptions<B> {
  readonly element: B
  readonly value: string
  readonly closeOnClick?: boolean | undefined
  readonly inset?: boolean | undefined
  readonly variant?: ItemVariant | undefined
}

/**
 * The props of a context menu, identical to the kit's context menu props:
 * `open`, `items` and the optional positioning and behaviour fields.
 */
export const ContextMenuProps = KitContextMenuProps

export type ContextMenuProps = typeof ContextMenuProps.Type

/**
 * What a context menu reports to its parent: the kit menu events without the
 * filter query.
 */
export const ContextMenuEvents = UiSchema.TaggedEnum({
  RequestedOpen: {
    reason: MenuChangeReason,
    triggerId: Schema.NullOr(Schema.String)
  },
  RequestedClose: { reason: MenuChangeReason },
  Picked: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
  Highlighted: {
    value: Schema.NullOr(Schema.String),
    reason: MenuHighlightReason
  },
  Settled: { open: Schema.Boolean }
})

export type ContextMenuEvents = typeof ContextMenuEvents.Type

/**
 * A context menu around an area of the page. It wraps the headless `Menu` of
 * `effect/ui/kit` with the original defaults (`side: "right"`,
 * `alignOffset: 4`, `align: "start"`, `sideOffset: 0`) and the shared
 * `data-slot` attributes and classes. A right click or a long press on the
 * trigger opens it at the pointer, and the Menu key or Shift+F10 opens it from
 * the keyboard. Escape, an outside press and choosing an item ask the parent
 * to close it; focus returns through the kit's `finalFocus` handling.
 */
export const ContextMenu = Html.component({
  name: "ContextMenu",
  props: ContextMenuProps,
  model: Schema.Null,
  message: ContextMenuEvents,
  events: ContextMenuEvents
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  parts: (p) =>
    p.child(Menu, {
      props: {
        ...p.props,
        align: p.props.align ?? "start",
        alignOffset: p.props.alignOffset ?? 4,
        side: p.props.side ?? "right",
        sideOffset: p.props.sideOffset ?? 0
      } satisfies MenuProps,
      onEmit: {
        RequestedOpen: ({ reason, triggerId }) =>
          ContextMenuEvents.RequestedOpen({ reason, triggerId }),
        RequestedClose: ({ reason }) =>
          ContextMenuEvents.RequestedClose({ reason }),
        Picked: ({ checked, value }) =>
          checked === undefined
            ? ContextMenuEvents.Picked({ value })
            : ContextMenuEvents.Picked({ value, checked }),
        Highlighted: ({ reason, value }) =>
          ContextMenuEvents.Highlighted({ value, reason }),
        RequestedQuery: () => undefined,
        Settled: ({ open }) => ContextMenuEvents.Settled({ open })
      },
      parts: (menu) => {
        const trigger = p.part(menu.contextTrigger, (b) =>
          b
            .class("review-desk-context-menu-trigger")
            .attr("data-slot", "context-menu-trigger"))

        const portal = p.part(menu.positioner, (b) =>
          b
            .class("review-desk-context-menu-portal")
            .attr("data-slot", "context-menu-portal"))

        const content = p.part(menu.popup, (b) =>
          b
            .class("review-desk-context-menu-content")
            .attr("data-slot", "context-menu-content"))

        const itemStyle = p.part(
          "div",
          (b, inset: boolean, variant: ItemVariant) =>
            b
              .class("review-desk-context-menu-item")
              .attr("data-slot", "context-menu-item")
              .attr("data-inset", inset ? "true" : undefined)
              .attr("data-variant", variant)
        )

        const item = View.wrapPart(
          menu.item,
          <Msg, R>(
            options: ItemOptions<DivElement<Msg, R>>
          ): DivElement<Msg, R> => {
            const {
              element,
              inset = false,
              variant = "default",
              ...kitOptions
            } = options
            return itemStyle(
              menu.item({ ...kitOptions, element }),
              inset,
              variant
            )
          }
        )

        return {
          trigger,
          portal,
          content,
          item,
          finalFocus: menu.finalFocus
        }
      }
    })
})
