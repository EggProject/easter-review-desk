import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  Sidebar,
  SidebarCollapsible,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarProviderEvents,
  SidebarRail,
  SidebarSide,
  SidebarTrigger,
  SidebarVariant,
  useSidebar
} from "../src/sidebar.ts"
import {
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem
} from "../src/sidebar-menu.ts"

const ContextStatus = Html.component({
  name: "ContextStatus",
  model: Schema.Null,
  message: Schema.Literal("ReadContext"),
  reads: { sidebar: SidebarProvider }
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const sidebar = useSidebar(h)
    return h.span
      .attr("role", "status")
      .children(
        `${sidebar.state}:${String(sidebar.open)}:${String(sidebar.openMobile)}:${String(sidebar.isMobile)}`
      )
  }
})

const FrameProps = Schema.Struct({
  isMobile: Schema.optional(Schema.Boolean),
  defaultOpen: Schema.optional(Schema.Boolean),
  open: Schema.optional(Schema.Boolean),
  side: Schema.optional(SidebarSide),
  variant: Schema.optional(SidebarVariant),
  collapsible: Schema.optional(SidebarCollapsible)
})

const FrameMessage = UiSchema.TaggedEnum({
  ProviderOpenChanged: { open: Schema.Boolean },
  ProviderMobileOpenChanged: { open: Schema.Boolean },
  PressedMenuButton: {}
})

const FrameEvents = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  ChangedMobileOpen: { open: Schema.Boolean },
  PressedMenuButton: {}
})

const Frame = Html.component({
  name: "SidebarFrame",
  props: FrameProps,
  model: Schema.Struct({ active: Schema.Boolean }),
  message: FrameMessage,
  events: FrameEvents
}).make({
  init: () => ({ active: true }),
  update: {
    ProviderOpenChanged: ($, { open }) =>
      $.emit(FrameEvents.ChangedOpen({ open })),
    ProviderMobileOpenChanged: ($, { open }) =>
      $.emit(FrameEvents.ChangedMobileOpen({ open })),
    PressedMenuButton: ($) =>
      $.evolve({ active: (active) => !active }).emit(
        FrameEvents.PressedMenuButton()
      )
  },
  view: (h, model) =>
    SidebarProvider(h, {
      props: {
        isMobile: h.props.isMobile,
        defaultOpen: h.props.defaultOpen,
        open: h.props.open
      },
      onEmit: {
        ChangedOpen: ({ open }) => FrameMessage.ProviderOpenChanged({ open }),
        ChangedMobileOpen: ({ open }) =>
          FrameMessage.ProviderMobileOpenChanged({ open })
      },
      view: (sidebar) =>
        sidebar.wrapper(h.div).children(
          Sidebar(h, {
            props: {
              side: h.props.side,
              variant: h.props.variant,
              collapsible: h.props.collapsible,
              mobileTitle: "Navigation",
              mobileDescription: "Review sections"
            },
            slots: {
              content: [
                SidebarHeader(h).children(
                  h.span
                    .attr("data-slot", "custom-header")
                    .children("Header text")
                ),
                SidebarContent(h).children(
                  SidebarGroup(h).children(
                    SidebarGroupLabel(h).children("Work"),
                    SidebarGroupContent(h).children(
                      SidebarMenu(h).children(
                        SidebarMenuItem(h).children(
                          SidebarMenuButton(h, {
                            props: {
                              isActive: model.active,
                              size: "sm",
                              variant: "outline",
                              tooltip: "Inbox"
                            },
                            onEmit: {
                              Pressed: () => FrameMessage.PressedMenuButton()
                            },
                            slots: {
                              content: [
                                h.span
                                  .attr("data-icon", "inbox")
                                  .attr("aria-hidden", "true"),
                                h.span.children("Inbox")
                              ]
                            }
                          }),
                          SidebarMenuBadge(h).children("3")
                        )
                      )
                    )
                  )
                ),
                SidebarFooter(h).children(
                  h.span
                    .attr("data-slot", "footer-text")
                    .children("Footer text")
                ),
                SidebarRail(h, { props: { label: "Resize sidebar" } })
              ]
            }
          }),
          SidebarInset(h).children(
            SidebarTrigger(h, {
              props: {
                label: "Toggle navigation",
                ariaLabel: "Toggle navigation"
              }
            }),
            ContextStatus(h, {}),
            h.div
              .attr("data-slot", "page-content")
              .children("Main content")
          )
        )
    })
})

describe("Sidebar", () => {
  it.effect("renders the desktop frame, navigation parts and context", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Frame, {})
      const wrapper = Locator.attr("data-slot", "sidebar-wrapper")
      const sidebar = Locator.attr("data-slot", "sidebar")
      const trigger = Locator.attr("data-slot", "sidebar-trigger")
      const rail = Locator.attr("data-slot", "sidebar-rail")
      const menuButton = HtmlLocator.role("button", { name: "Inbox" })

      yield* play.expect(wrapper).toExist()
      yield* play.expect(wrapper).toHaveStyle({
        "--sidebar-width": "16rem",
        "--sidebar-width-icon": "3rem"
      })
      yield* play.expect(sidebar).toHaveAttributes({
        "data-state": "expanded",
        "data-collapsible": "",
        "data-variant": "sidebar",
        "data-side": "left",
        "data-slot": "sidebar"
      })
      yield* play.expect(Locator.attr("data-slot", "sidebar-gap")).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-container"))
        .toHaveAttribute("data-side", "left")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-inner"))
        .toHaveAttributes({
          "data-sidebar": "sidebar",
          "data-slot": "sidebar-inner"
        })

      yield* play
        .expect(Locator.attr("data-slot", "sidebar-header"))
        .toHaveAttribute("data-sidebar", "header")
      yield* play
        .expect(Locator.attr("data-slot", "custom-header"))
        .toHaveText("Header text")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-content"))
        .toHaveAttribute("data-sidebar", "content")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-group"))
        .toHaveAttribute("data-sidebar", "group")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-group-label"))
        .toHaveText("Work")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-group-content"))
        .toHaveAttribute("data-sidebar", "group-content")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-footer"))
        .toHaveAttribute("data-sidebar", "footer")
      yield* play
        .expect(Locator.attr("data-slot", "footer-text"))
        .toHaveText("Footer text")

      yield* play
        .expect(Locator.attr("data-slot", "sidebar-menu"))
        .toHaveAttribute("data-sidebar", "menu")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-menu-item"))
        .toHaveAttribute("data-sidebar", "menu-item")
      yield* play.expect(Locator.attr("data-icon", "inbox")).toExist()
      yield* play.expect(menuButton).toHaveAttributes({
        type: "button",
        "data-slot": "sidebar-menu-button",
        "data-sidebar": "menu-button",
        "data-size": "sm",
        "data-variant": "outline",
        "data-active": ""
      })
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveAttributes({
          "data-sidebar": "menu-badge",
          "data-slot": "sidebar-menu-badge"
        })
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveText("3")

      yield* play.expect(Locator.attr("data-slot", "sidebar-inset")).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "page-content"))
        .toHaveText("Main content")

      yield* play.expect(trigger).toHaveAttributes({
        "data-sidebar": "trigger",
        "data-slot": "sidebar-trigger",
        "aria-label": "Toggle navigation"
      })
      yield* play.expect(trigger).toHaveAccessibleName("Toggle navigation")
      yield* play
        .expect(Locator.attr("class", "review-desk-sidebar-sr-only"))
        .toHaveText("Toggle navigation")
      yield* play.expect(rail).toHaveAttributes({
        "data-sidebar": "rail",
        "data-slot": "sidebar-rail",
        "aria-label": "Resize sidebar",
        title: "Resize sidebar",
        tabindex: "-1"
      })
      yield* play
        .expect(Locator.attr("role", "status"))
        .toHaveText("expanded:true:false:false")

      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("toggles the desktop sidebar from the trigger and the rail", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Frame, {})
      const sidebar = Locator.attr("data-slot", "sidebar")
      const trigger = Locator.attr("data-slot", "sidebar-trigger")
      const rail = Locator.attr("data-slot", "sidebar-rail")
      const status = Locator.attr("role", "status")

      yield* play.click(trigger)
      yield* play.expect(sidebar).toHaveAttributes({
        "data-state": "collapsed",
        "data-collapsible": "offcanvas"
      })
      yield* play.expect(status).toHaveText("collapsed:false:false:false")

      yield* play.click(rail)
      yield* play.expect(sidebar).toHaveAttributes({
        "data-state": "expanded",
        "data-collapsible": ""
      })
      yield* play.expect(status).toHaveText("expanded:true:false:false")

      expect(play.root.emitted).toStrictEqual([
        FrameEvents.ChangedOpen({ open: false }),
        FrameEvents.ChangedOpen({ open: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("emits the requested toggle without changing controlled open", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Frame, { open: false })
      const sidebar = Locator.attr("data-slot", "sidebar")
      const status = Locator.attr("role", "status")

      yield* play.expect(status).toHaveText("collapsed:false:false:false")
      yield* play.click(Locator.attr("data-slot", "sidebar-trigger"))
      yield* play.expect(status).toHaveText("collapsed:false:false:false")
      yield* play.expect(sidebar).toHaveAttributes({
        "data-state": "collapsed",
        "data-collapsible": "offcanvas"
      })

      expect(play.root.emitted).toStrictEqual([
        FrameEvents.ChangedOpen({ open: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("opens and closes the mobile sheet apart from desktop state", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Frame, { isMobile: true })
      const dialog = HtmlLocator.role("dialog", { name: "Navigation" })
      const status = Locator.attr("role", "status")

      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(status).toHaveText("expanded:true:false:true")

      yield* play.click(Locator.attr("data-slot", "sidebar-trigger"))

      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveAttributes({
        "data-slot": "sidebar",
        "data-sidebar": "sidebar",
        "data-mobile": "true",
        "data-side": "left"
      })
      yield* play.expect(
        HtmlLocator.role("heading", { name: "Navigation", level: 2 })
      ).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "sheet-description"))
        .toHaveText("Review sections")
      yield* play
        .expect(Locator.attr("data-slot", "sheet-overlay"))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "custom-header"))
        .toHaveText("Header text")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveText("3")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-rail"))
        .toHaveAttribute("aria-label", "Resize sidebar")
      yield* play.expect(status).toHaveText("expanded:true:true:true")

      yield* play.click(Locator.attr("data-slot", "sheet-overlay"))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(status).toHaveText("expanded:true:false:true")

      expect(play.root.emitted).toStrictEqual([
        FrameEvents.ChangedMobileOpen({ open: true }),
        FrameEvents.ChangedMobileOpen({ open: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders one plain frame when collapsing is disabled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Frame, { collapsible: "none" })
      const sidebar = Locator.attr("data-slot", "sidebar")

      yield* play.expect(sidebar).toExist()
      yield* play
        .expect(sidebar)
        .toHaveAttribute("class", "review-desk-sidebar-plain")
      yield* play.expect(sidebar).toHaveAttribute("data-state", false)
      yield* play.expect(Locator.attr("data-slot", "sidebar-gap")).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-container"))
        .toBeAbsent()
      yield* play
        .expect(Locator.attr("data-slot", "custom-header"))
        .toHaveText("Header text")

      yield* play.click(Locator.attr("data-slot", "sidebar-trigger"))
      yield* play
        .expect(Locator.attr("role", "status"))
        .toHaveText("collapsed:false:false:false")
      yield* play.expect(sidebar).toHaveAttribute("data-state", false)

      expect(play.root.emitted).toStrictEqual([
        FrameEvents.ChangedOpen({ open: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the side, variant and icon collapse state", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Frame, {
        side: "right",
        variant: "floating",
        collapsible: "icon",
        defaultOpen: false
      })
      const sidebar = Locator.attr("data-slot", "sidebar")

      yield* play.expect(sidebar).toHaveAttributes({
        "data-state": "collapsed",
        "data-collapsible": "icon",
        "data-variant": "floating",
        "data-side": "right"
      })
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-container"))
        .toHaveAttribute("data-side", "right")

      yield* play.click(Locator.attr("data-slot", "sidebar-trigger"))
      yield* play.expect(sidebar).toHaveAttributes({
        "data-state": "expanded",
        "data-collapsible": "",
        "data-variant": "floating",
        "data-side": "right"
      })

      expect(play.root.emitted).toStrictEqual([
        FrameEvents.ChangedOpen({ open: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("emits menu presses and shows the tooltip only while collapsed", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Frame, { defaultOpen: false })
      const menuButton = HtmlLocator.role("button", { name: "Inbox" })
      const tooltip = Locator.attr("data-slot", "tooltip-content")
      const status = Locator.attr("role", "status")

      yield* play.expect(status).toHaveText("collapsed:false:false:false")
      yield* play.expect(menuButton).toHaveAttribute("data-active", "")
      yield* play
        .expect(menuButton)
        .toHaveAttribute("data-trigger-disabled", false)
      yield* play.expect(tooltip).toHaveAttribute("data-closed")

      yield* play.focus(menuButton)
      yield* play.expect(tooltip).toHaveAttribute("data-open")
      yield* play.expect(tooltip).toHaveText("Inbox")
      yield* play.expect(menuButton).toHaveAttribute("data-popup-open")

      yield* play.click(menuButton)
      yield* play.expect(menuButton).toHaveAttribute("data-active", false)
      yield* play.expect(tooltip).toHaveAttribute("data-closed")

      yield* play.click(Locator.attr("data-slot", "sidebar-trigger"))
      yield* play.expect(status).toHaveText("expanded:true:false:false")
      yield* play.expect(tooltip).toHaveAttribute("data-closed")
      yield* play.expect(menuButton).toHaveAttribute("data-trigger-disabled")

      expect(play.root.emitted).toStrictEqual([
        FrameEvents.PressedMenuButton(),
        FrameEvents.ChangedOpen({ open: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("toggles the desktop sidebar with Ctrl+B and Meta+B", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(SidebarProvider, {}, {
        elements: Html.vocabulary,
        view: (sidebar, h) =>
          sidebar.wrapper(h.div).children(
            h.span.attr("role", "status").children(sidebar.state)
          )
      })
      const status = Locator.attr("role", "status")

      scene
        .expect(status).toHaveText("expanded")
        .fireDocument("keydown", { key: "b", ctrl: true })
        .expectDefaultPrevented()
        .emitted(SidebarProviderEvents.ChangedOpen({ open: false }))
        .expect(status).toHaveText("collapsed")
        .fireDocument("keydown", { key: "b", meta: true })
        .expectDefaultPrevented()
        .emitted(SidebarProviderEvents.ChangedOpen({ open: true }))
        .expect(status).toHaveText("expanded")
        .fireDocument("keydown", { key: "b", ctrl: true, composing: true })
        .expectDefaultPrevented(false)
        .expectIgnored()
        .fireDocument("keydown", { key: "b" })
        .expectDefaultPrevented(false)
        .expectIgnored()
        .fireDocument("keydown", { key: "x", ctrl: true })
        .expectDefaultPrevented(false)
        .expectIgnored()
        .expect(status).toHaveText("expanded")

      expect(scene.current.emitted).toStrictEqual([])
      expect(scene.current.pending).toStrictEqual([])
    })
  )
})
