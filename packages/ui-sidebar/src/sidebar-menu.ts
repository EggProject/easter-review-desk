import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Tooltip } from "@easter-review-desk/ui-tooltip/tooltip"
import { sidebarAttributes, SidebarProvider } from "./sidebar.ts"

export const SidebarMenuButtonVariant = Schema.Literals(["default", "outline"])
export type SidebarMenuButtonVariant = typeof SidebarMenuButtonVariant.Type

export const SidebarMenuButtonSize = Schema.Literals(["default", "sm", "lg"])
export type SidebarMenuButtonSize = typeof SidebarMenuButtonSize.Type

export const SidebarMenuButtonProps = Schema.Struct({
  isActive: Schema.optional(Schema.Boolean),
  variant: Schema.optional(SidebarMenuButtonVariant),
  size: Schema.optional(SidebarMenuButtonSize),
  tooltip: Schema.optional(Schema.String),
  disabled: Schema.optional(Schema.Boolean)
})
export type SidebarMenuButtonProps = typeof SidebarMenuButtonProps.Type

export const SidebarMenuButtonEvents = UiSchema.TaggedEnum({ Pressed: {} })
export type SidebarMenuButtonEvents = typeof SidebarMenuButtonEvents.Type

const SidebarMenuButtonMessage = UiSchema.TaggedEnum({
  PressedMenuButton: {}
})

export const SidebarMenuButton = Html.component({
  name: "SidebarMenuButton",
  props: SidebarMenuButtonProps,
  model: Schema.Null,
  message: SidebarMenuButtonMessage,
  events: SidebarMenuButtonEvents,
  reads: { sidebar: SidebarProvider },
  slots: ["content"]
}).make({
  init: () => null,
  update: {
    PressedMenuButton: ($) => $.emit(SidebarMenuButtonEvents.Pressed())
  },
  view: (h) => {
    const sidebar = h.reads.sidebar
    const isActive = h.props.isActive === true
    const variant: SidebarMenuButtonVariant = h.props.variant ?? "default"
    const size: SidebarMenuButtonSize = h.props.size ?? "default"
    const button = h.button
      .class("review-desk-sidebar-menu-button")
      .attrs({
        type: "button",
        "data-slot": "sidebar-menu-button",
        "data-sidebar": "menu-button",
        "data-size": size,
        "data-variant": variant,
        "data-active": isActive ? "" : undefined
      })
      .disabled(h.props.disabled === true)
      .on("click", SidebarMenuButtonMessage.PressedMenuButton())
      .children(h.slots.content)
    const tooltipText = h.props.tooltip
    if (tooltipText === undefined) return button
    return Tooltip(h, {
      props: {
        side: "right",
        align: "center",
        disabled: sidebar.state !== "collapsed" || sidebar.isMobile
      },
      view: (tooltip) =>
        h.div.class("review-desk-sidebar-menu-button-tooltip").children(
          tooltip.trigger(button).attr("data-slot", "sidebar-menu-button"),
          tooltip.positioner(h.div).children(
            tooltip.popup(h.div).children(
              tooltip.arrow(h.div),
              tooltipText
            )
          )
        )
    })
  }
})

export const SidebarMenu = <Message>(h: Html.H<Message>) =>
  h.ul
    .class("review-desk-sidebar-menu")
    .attrs(sidebarAttributes("sidebar-menu"))

export const SidebarMenuItem = <Message>(h: Html.H<Message>) =>
  h.li
    .class("review-desk-sidebar-menu-item")
    .attrs(sidebarAttributes("sidebar-menu-item"))

export const SidebarMenuBadge = <Message>(h: Html.H<Message>) =>
  h.div
    .class("review-desk-sidebar-menu-badge")
    .attrs(sidebarAttributes("sidebar-menu-badge"))
