import { Schema } from "effect"
import { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Menu, MenuEvents, MenuProps } from "effect/ui/kit"
import type { MenuTriggerOptions } from "effect/ui/kit"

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

type ItemVariant = "default" | "destructive"

interface ItemOptions<B> {
  readonly element: B
  readonly value: string
  readonly closeOnClick?: boolean | undefined
  readonly inset?: boolean | undefined
  readonly variant?: ItemVariant | undefined
}

interface CheckItemOptions<B> {
  readonly element: B
  readonly value: string
  readonly closeOnClick?: boolean | undefined
  readonly inset?: boolean | undefined
}

interface GroupOptions<B> {
  readonly element: B
  readonly group: string
}

interface LabelOptions<B> extends GroupOptions<B> {
  readonly inset?: boolean | undefined
}

const icon = (points: string) =>
  new Html.Element<never>("svg")
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "aria-hidden": "true"
    })
    .children(new Html.Element<never>("polyline").attr("points", points))

const checkIcon = () => icon("20 6 9 17 4 12")

const chevronRightIcon = () =>
  icon("9 18 15 12 9 6").class("review-desk-dropdown-menu-sub-trigger-icon")

/** The caller owns open state. The kit handles dismissal, focus and keyboard navigation. */
export const DropdownMenu = Html.component({
  name: "DropdownMenu",
  props: MenuProps,
  model: Schema.Null,
  message: MenuEvents,
  events: MenuEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  parts: (p) =>
    p.child(Menu, {
      props: {
        ...p.props,
        align: p.props.align ?? "start",
        alignOffset: p.props.alignOffset ??
          (p.props.parentItem === undefined ? 0 : -3),
        side: p.props.side ??
          (p.props.parentItem === undefined ? "bottom" : "inline-end"),
        sideOffset: p.props.sideOffset ??
          (p.props.parentItem === undefined ? 4 : 0)
      } satisfies MenuProps,
      onEmit: {
        RequestedOpen: (event) => event,
        RequestedClose: (event) => event,
        Picked: (event) => event,
        Highlighted: (event) => event,
        RequestedQuery: (event) => event,
        Settled: (event) => event
      },
      parts: (menu) => {
        const checkboxIndicator = (value: string) => {
          const span = new Html.Element<
            MenuEvents,
            never,
            Html.EventsOf<"span">,
            HTMLSpanElement,
            "span"
          >("span")
            .class("review-desk-dropdown-menu-indicator")
            .attr("data-slot", "dropdown-menu-checkbox-item-indicator")
            .children(checkIcon())
          const indicator = menu.checkboxItemIndicator({
            element: span,
            value,
            keepMounted: true
          })
          return indicator === undefined ? span : indicator
        }

        const radioIndicator = (value: string) => {
          const span = new Html.Element<
            MenuEvents,
            never,
            Html.EventsOf<"span">,
            HTMLSpanElement,
            "span"
          >("span")
            .class("review-desk-dropdown-menu-indicator")
            .attr("data-slot", "dropdown-menu-radio-item-indicator")
            .children(checkIcon())
          const indicator = menu.radioItemIndicator({
            element: span,
            value,
            keepMounted: true
          })
          return indicator === undefined ? span : indicator
        }

        const triggerStyle = p.part("button", (b) =>
          b.attr("data-slot", "dropdown-menu-trigger"))

        const portalStyle = p.part("div", (b) =>
          b
            .class("review-desk-dropdown-menu-portal")
            .attr("data-slot", "dropdown-menu-portal"))

        const contentStyle = p.part("div", (b) =>
          b
            .class("review-desk-dropdown-menu-content")
            .attr("data-slot", "dropdown-menu-content"))

        const subContentStyle = p.part("div", (b) =>
          b
            .class(
              "review-desk-dropdown-menu-content",
              "review-desk-dropdown-menu-sub-content"
            )
            .attr("data-slot", "dropdown-menu-sub-content"))

        const groupStyle = p.part("div", (b) =>
          b
            .class("review-desk-dropdown-menu-group")
            .attr("data-slot", "dropdown-menu-group"))

        const labelStyle = p.part(
          "div",
          (b, inset: boolean) =>
            b
              .class("review-desk-dropdown-menu-label")
              .attr("data-slot", "dropdown-menu-label")
              .attr("data-inset", inset ? "true" : undefined)
        )

        const itemStyle = p.part(
          "div",
          (
            b,
            inset: boolean,
            variant: ItemVariant,
            submenuTrigger: boolean
          ) =>
            b
              .class("review-desk-dropdown-menu-item")
              .attr(
                "data-slot",
                submenuTrigger
                  ? "dropdown-menu-sub-trigger"
                  : "dropdown-menu-item"
              )
              .attr("data-inset", inset ? "true" : undefined)
              .attr("data-variant", submenuTrigger ? undefined : variant)
        )

        const checkboxItemStyle = p.part(
          "div",
          (b, value: string, inset: boolean) =>
            b
              .class(
                "review-desk-dropdown-menu-item",
                "review-desk-dropdown-menu-checkbox-item"
              )
              .attr("data-slot", "dropdown-menu-checkbox-item")
              .attr("data-inset", inset ? "true" : undefined)
              .children(checkboxIndicator(value))
        )

        const radioItemStyle = p.part(
          "div",
          (b, value: string, inset: boolean) =>
            b
              .class(
                "review-desk-dropdown-menu-item",
                "review-desk-dropdown-menu-radio-item"
              )
              .attr("data-slot", "dropdown-menu-radio-item")
              .attr("data-inset", inset ? "true" : undefined)
              .children(radioIndicator(value))
        )

        const submenuTriggerStyle = p.part(
          "div",
          (b, inset: boolean) =>
            b
              .class("review-desk-dropdown-menu-sub-trigger")
              .attr("data-slot", "dropdown-menu-sub-trigger")
              .attr("data-inset", inset ? "true" : undefined)
              .forward((node) => node.children(chevronRightIcon()))
        )

        const radioGroupStyle = p.part("div", (b) =>
          b
            .class("review-desk-dropdown-menu-radio-group")
            .attr("data-slot", "dropdown-menu-radio-group"))

        const separatorStyle = p.part("div", (b) =>
          b
            .class("review-desk-dropdown-menu-separator")
            .attr("data-slot", "dropdown-menu-separator"))

        const trigger = View.wrapPart(
          menu.trigger,
          <Msg, R>(
            options: MenuTriggerOptions & {
              readonly element: ButtonElement<Msg, R>
            }
          ): ButtonElement<Msg, R> =>
            triggerStyle(menu.trigger(options))
        )

        const portal = View.wrapPart(
          menu.positioner,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            portalStyle(menu.positioner(element))
        )

        const content = View.wrapPart(
          menu.popup,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            contentStyle(menu.popup(element))
        )

        const subContent = View.wrapPart(
          menu.popup,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            subContentStyle(menu.popup(element))
        )

        const group = View.wrapPart(
          menu.group,
          <Msg, R>(
            options: GroupOptions<DivElement<Msg, R>>
          ): DivElement<Msg, R> => groupStyle(menu.group(options))
        )

        const label = View.wrapPart(
          menu.groupLabel,
          <Msg, R>(
            options: LabelOptions<DivElement<Msg, R>>
          ): DivElement<Msg, R> =>
            labelStyle(
              menu.groupLabel({
                element: options.element,
                group: options.group
              }),
              options.inset === true
            )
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
            const submenuTrigger =
              element.elementAttrs["data-slot"] ===
                "dropdown-menu-sub-trigger"
            return itemStyle(
              menu.item({ ...kitOptions, element }),
              inset,
              variant,
              submenuTrigger
            )
          }
        )

        const checkboxItem = View.wrapPart(
          menu.checkboxItem,
          <Msg, R>(
            options: CheckItemOptions<DivElement<Msg, R>>
          ): DivElement<Msg, R> => {
            const { inset = false, ...kitOptions } = options
            return checkboxItemStyle(
              menu.checkboxItem(kitOptions),
              options.value,
              inset
            )
          }
        )

        const radioItem = View.wrapPart(
          menu.radioItem,
          <Msg, R>(
            options: CheckItemOptions<DivElement<Msg, R>>
          ): DivElement<Msg, R> => {
            const { inset = false, ...kitOptions } = options
            return radioItemStyle(
              menu.radioItem(kitOptions),
              options.value,
              inset
            )
          }
        )

        const submenuTrigger = View.wrapPart(
          menu.submenuTrigger,
          <Msg, R>(
            element: DivElement<Msg, R>,
            options?: { readonly inset?: boolean | undefined }
          ): DivElement<Msg, R> =>
            submenuTriggerStyle(
              menu.submenuTrigger(element),
              options?.inset === true
            )
        )

        const radioGroup = View.wrapPart(
          menu.radioGroup,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            radioGroupStyle(menu.radioGroup(element))
        )

        const separator = View.wrapPart(
          menu.separator,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            separatorStyle(menu.separator(element))
        )

        return {
          trigger,
          portal,
          content,
          subContent,
          group,
          label,
          item,
          checkboxItem,
          radioItem,
          submenuTrigger,
          radioGroup,
          separator,
          finalFocus: menu.finalFocus
        }
      }
    })
})

/**
 * The shortcut label of a menu item. It takes the caller's `h`, returns the
 * chainable span, and the caller adds the translated shortcut text.
 */
export const DropdownMenuShortcut = <Msg>(h: Html.H<Msg>) =>
  h.span
    .class("review-desk-dropdown-menu-shortcut")
    .attr("data-slot", "dropdown-menu-shortcut")
