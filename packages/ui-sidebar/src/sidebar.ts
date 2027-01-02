import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { Button } from "@easter-review-desk/ui-button/button"
import { Sheet } from "@easter-review-desk/ui-sheet/sheet"

const SIDEBAR_SLOT = "sidebar" as const

export function sidebarAttributes(slot: `sidebar-${string}`) {
  return { "data-slot": slot, "data-sidebar": slot.slice(slot.indexOf("-") + 1) }
}

export const SidebarState = Schema.Literals(["expanded", "collapsed"])
export type SidebarState = typeof SidebarState.Type

export const SidebarSide = Schema.Literals(["left", "right"])
export type SidebarSide = typeof SidebarSide.Type

export const SidebarVariant = Schema.Literals(["sidebar", "floating", "inset"])
export type SidebarVariant = typeof SidebarVariant.Type

export const SidebarCollapsible = Schema.Literals(["offcanvas", "icon", "none"])
export type SidebarCollapsible = typeof SidebarCollapsible.Type

export const SidebarContext = Schema.Struct({
  state: SidebarState,
  open: Schema.Boolean,
  openMobile: Schema.Boolean,
  isMobile: Schema.Boolean
})
export type SidebarContext = typeof SidebarContext.Type

export const SidebarProviderProps = Schema.Struct({
  isMobile: Schema.optional(Schema.Boolean),
  defaultOpen: Schema.optional(Schema.Boolean),
  open: Schema.optional(Schema.Boolean)
})
export type SidebarProviderProps = typeof SidebarProviderProps.Type

export const SidebarProviderEvents = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  ChangedMobileOpen: { open: Schema.Boolean }
})
export type SidebarProviderEvents = typeof SidebarProviderEvents.Type

export const SidebarProviderMessage = UiSchema.TaggedEnum({
  ToggledSidebar: {},
  ChangedSidebarOpen: { open: Schema.Boolean },
  ChangedMobileSidebarOpen: { open: Schema.Boolean }
})
export type SidebarProviderMessage = typeof SidebarProviderMessage.Type

export const SidebarProvider = Html.component({
  name: "SidebarProvider",
  props: SidebarProviderProps,
  model: Schema.Struct({
    open: Schema.Boolean,
    openMobile: Schema.Boolean
  }),
  message: SidebarProviderMessage,
  events: SidebarProviderEvents,
  shares: {
    value: ({ model, props }): SidebarContext => {
      const open = props.open ?? model.open
      return {
        state: open ? "expanded" : "collapsed",
        open,
        openMobile: model.openMobile,
        isMobile: props.isMobile === true
      }
    },
    schema: SidebarContext,
    receives: [
      "ToggledSidebar",
      "ChangedSidebarOpen",
      "ChangedMobileSidebarOpen"
    ]
  }
}).make({
  init: ($) => ({
    open: $.props.defaultOpen ?? true,
    openMobile: false
  }),
  update: {
    ToggledSidebar: ($) => {
      if ($.props.isMobile === true) {
        const open = !$.model.openMobile
        return $.evolve({ openMobile: open }).emit(
          SidebarProviderEvents.ChangedMobileOpen({ open })
        )
      }
      const open = !($.props.open ?? $.model.open)
      const step = $.props.open === undefined
        ? $.evolve({ open })
        : $.set($.model)
      return step.emit(SidebarProviderEvents.ChangedOpen({ open }))
    },
    ChangedSidebarOpen: ($, { open }) => {
      if (($.props.open ?? $.model.open) === open) return $.model
      const step = $.props.open === undefined
        ? $.evolve({ open })
        : $.set($.model)
      return step.emit(SidebarProviderEvents.ChangedOpen({ open }))
    },
    ChangedMobileSidebarOpen: ($, { open }) => {
      if ($.model.openMobile === open) return $.model
      return $.evolve({ openMobile: open }).emit(
        SidebarProviderEvents.ChangedMobileOpen({ open })
      )
    }
  },
  subscriptions: () => [
    HtmlSubscription.onDocument(
      "keydown",
      ({ key, ctrl, meta, composing }) =>
        !composing && key === "b" && (ctrl || meta)
          ? SidebarProviderMessage.ToggledSidebar()
          : undefined,
      { preventDefault: true }
    )
  ],
  parts: (p, model) => {
    const open = p.props.open ?? model.open
    const state: SidebarState = open ? "expanded" : "collapsed"
    return {
      state,
      open,
      openMobile: model.openMobile,
      isMobile: p.props.isMobile === true,
      wrapper: p.part("div", (builder) =>
        builder
          .class("review-desk-sidebar-wrapper")
          .attr("data-slot", "sidebar-wrapper")
          .style({
            "--sidebar-width": "16rem",
            "--sidebar-width-icon": "3rem"
          })
      )
    }
  }
})

/**
 * Reads the nearest SidebarProvider inside a component view that declares
 * `reads: { sidebar: SidebarProvider }`. The returned value is the provider's
 * shared state; send `SidebarProviderMessage` values with `$.send` from an
 * update to change it.
 */
export const useSidebar = (
  h: { readonly reads: { readonly sidebar: SidebarContext } }
): SidebarContext => h.reads.sidebar

export const SidebarProps = Schema.Struct({
  side: Schema.optional(SidebarSide),
  variant: Schema.optional(SidebarVariant),
  collapsible: Schema.optional(SidebarCollapsible),
  mobileTitle: Schema.String,
  mobileDescription: Schema.String
})
export type SidebarProps = typeof SidebarProps.Type

const SidebarMessage = UiSchema.TaggedEnum({
  RequestedOpenMobileSheet: {},
  RequestedCloseMobileSheet: {},
  SettledMobileSheet: {}
})

export const Sidebar = Html.component({
  name: "Sidebar",
  props: SidebarProps,
  model: Schema.Null,
  message: SidebarMessage,
  reads: { sidebar: SidebarProvider },
  slots: ["content"]
}).make({
  init: () => null,
  update: {
    RequestedOpenMobileSheet: ($) =>
      $.send(
        SidebarProvider,
        SidebarProviderMessage.ChangedMobileSidebarOpen({ open: true })
      ),
    RequestedCloseMobileSheet: ($) =>
      $.send(
        SidebarProvider,
        SidebarProviderMessage.ChangedMobileSidebarOpen({ open: false })
      ),
    SettledMobileSheet: ($) => $.model
  },
  view: (h) => {
    const sidebar = h.reads.sidebar
    const side: SidebarSide = h.props.side ?? "left"
    const variant: SidebarVariant = h.props.variant ?? "sidebar"
    const collapsible: SidebarCollapsible = h.props.collapsible ?? "offcanvas"

    if (collapsible === "none") {
      return h.div
        .class("review-desk-sidebar-plain")
        .attr("data-slot", SIDEBAR_SLOT)
        .children(h.slots.content)
    }

    if (sidebar.isMobile) {
      return Sheet(h, {
        props: { open: sidebar.openMobile, side },
        onEmit: {
          RequestedOpen: () => SidebarMessage.RequestedOpenMobileSheet(),
          RequestedClose: () => SidebarMessage.RequestedCloseMobileSheet(),
          Settled: () => SidebarMessage.SettledMobileSheet()
        },
        view: (sheet) =>
          h.div.class("review-desk-sidebar-mobile-host").children(
            sheet.portal(h.div)?.children(
              sheet.backdrop(h.div),
              sheet
                .popup(h.div)
                .class("review-desk-sidebar-mobile-content")
                .attrs({
                  "data-sidebar": SIDEBAR_SLOT,
                  "data-slot": SIDEBAR_SLOT,
                  "data-mobile": "true"
                })
                .children(
                  h.div.class("review-desk-sidebar-sr-only").children(
                    sheet.title(h.h2).children(h.props.mobileTitle),
                    sheet.description(h.p).children(h.props.mobileDescription)
                  ),
                  h.div
                    .class("review-desk-sidebar-mobile-inner")
                    .children(h.slots.content)
                )
            )
          )
      })
    }

    return h.div
      .class("review-desk-sidebar")
      .attrs({
        "data-state": sidebar.state,
        "data-collapsible": sidebar.state === "collapsed" ? collapsible : "",
        "data-variant": variant,
        "data-side": side,
        "data-slot": SIDEBAR_SLOT
      })
      .children(
        h.div
          .class("review-desk-sidebar-gap")
          .attr("data-slot", "sidebar-gap"),
        h.div
          .class("review-desk-sidebar-container")
          .attrs({
            "data-side": side,
            "data-slot": "sidebar-container"
          })
          .children(
            h.div
              .class("review-desk-sidebar-inner")
              .attrs({
                "data-sidebar": SIDEBAR_SLOT,
                "data-slot": "sidebar-inner"
              })
              .children(h.slots.content)
          )
      )
  }
})

const PanelLeftIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "aria-hidden": "true"
    })
    .children(
      h.rect.attrs({ width: String(18), height: String(18), x: String(3), y: String(3), rx: String(2) }),
      h.path.attr("d", "M9 3v18")
    )

export const SidebarTriggerProps = Schema.Struct({
  label: Schema.String,
  ariaLabel: Schema.optional(Schema.String)
})
export type SidebarTriggerProps = typeof SidebarTriggerProps.Type

const SidebarTriggerMessage = UiSchema.TaggedEnum({ PressedTrigger: {} })

export const SidebarTrigger = Html.component({
  name: "SidebarTrigger",
  props: SidebarTriggerProps,
  model: Schema.Null,
  message: SidebarTriggerMessage
}).make({
  init: () => null,
  update: {
    PressedTrigger: ($) =>
      $.send(SidebarProvider, SidebarProviderMessage.ToggledSidebar())
  },
  view: (h) =>
    Button(h, { onPress: SidebarTriggerMessage.PressedTrigger() })
      .class("review-desk-sidebar-trigger")
      .attrs({
        "data-sidebar": "trigger",
        "data-slot": "sidebar-trigger",
        "aria-label": h.props.ariaLabel
      })
      .children(
        PanelLeftIcon(h),
        h.span
          .class("review-desk-sidebar-sr-only")
          .children(h.props.label)
      )
})

export const SidebarRailProps = Schema.Struct({ label: Schema.String })
export type SidebarRailProps = typeof SidebarRailProps.Type

const SidebarRailMessage = UiSchema.TaggedEnum({ PressedRail: {} })

export const SidebarRail = Html.component({
  name: "SidebarRail",
  props: SidebarRailProps,
  model: Schema.Null,
  message: SidebarRailMessage
}).make({
  init: () => null,
  update: {
    PressedRail: ($) =>
      $.send(SidebarProvider, SidebarProviderMessage.ToggledSidebar())
  },
  view: (h) =>
    h.button
      .class("review-desk-sidebar-rail")
      .attrs({
        ...sidebarAttributes("sidebar-rail"),
        "aria-label": h.props.label,
        "title": h.props.label,
        tabindex: String(-1)
      })
      .on("click", SidebarRailMessage.PressedRail())
})

export const SidebarInset = <Message>(h: Html.H<Message>) =>
  h.main
    .class("review-desk-sidebar-inset")
    .attr("data-slot", "sidebar-inset")

function sidebarPart<Message>(h: Html.H<Message>, slot: `sidebar-${string}`) {
  return h.div
    .class("review-desk-" + slot)
    .attrs(sidebarAttributes(slot))
}

export const SidebarHeader = <Message>(h: Html.H<Message>) => sidebarPart(h, "sidebar-header")
export const SidebarFooter = <Message>(h: Html.H<Message>) => sidebarPart(h, "sidebar-footer")
export const SidebarContent = <Message>(h: Html.H<Message>) => sidebarPart(h, "sidebar-content")
export const SidebarGroup = <Message>(h: Html.H<Message>) => sidebarPart(h, "sidebar-group")
export const SidebarGroupLabel = <Message>(h: Html.H<Message>) => sidebarPart(h, "sidebar-group-label")
export const SidebarGroupContent = <Message>(h: Html.H<Message>) => sidebarPart(h, "sidebar-group-content")
