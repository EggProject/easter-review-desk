import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { SidebarProvider } from "@easter-review-desk/ui-sidebar/sidebar"
import {
  AppHeader,
  AppHeaderEvents,
  AppHeaderProps
} from "../src/app-header.ts"
import type { AppHeaderLabels } from "../src/app-header.ts"
import type { AccountLabels } from "@easter-review-desk/ui-account/account"

const accountLabels: AccountLabels = {
  open: "Account",
  title: "Extension keys",
  revokeHint: "Once you revoke a key, you can no longer use it to submit pages.",
  keyName: "Key name",
  create: "Create key",
  created: "New API key",
  copyHint: "Copy this key to the extension settings. You can only see it once.",
  failed: "The action failed. Try again.",
  revoke: "Revoke",
  signOut: "Sign out",
  close: "Close"
}

const labels: AppHeaderLabels = {
  toggleSidebar: "Toggle sidebar",
  toggleSidebarLabel: "Toggle sidebar control",
  breadcrumb: "Breadcrumb",
  inbox: "Inbox",
  decisions: "Decisions",
  submissions: "Submissions"
}

const hungarianLabels: AppHeaderLabels = {
  toggleSidebar: "Oldalsáv váltása",
  toggleSidebarLabel: "Oldalsáv vezérlő",
  breadcrumb: "Morzsamenü",
  inbox: "Beérkező",
  decisions: "Döntések",
  submissions: "Beküldések"
}

const baseProps: AppHeaderProps = {
  screen: { name: "inbox" },
  labels,
  account: { labels: accountLabels, keys: [] }
}

const propsWith = (overrides: Partial<AppHeaderProps>): AppHeaderProps => ({
  ...baseProps,
  ...overrides
})

const FrameMessage = UiSchema.TaggedEnum({
  RequestedOpenInbox: {},
  ChangedAccountOpen: { open: Schema.Boolean },
  RequestedKeyCreation: { name: Schema.String },
  RequestedKeyRevocation: { keyId: Schema.String },
  RequestedSignOut: {},
  ChangedSidebarOpen: { open: Schema.Boolean },
  PressedSearch: {}
})

const Frame = Html.component({
  name: "AppHeaderFrame",
  props: AppHeaderProps,
  model: Schema.Struct({
    sidebarOpen: Schema.Boolean,
    searched: Schema.Boolean
  }),
  message: FrameMessage,
  events: AppHeaderEvents
}).make({
  init: () => ({ sidebarOpen: true, searched: false }),
  update: {
    RequestedOpenInbox: ($) => $.emit(AppHeaderEvents.RequestedOpenInbox()),
    ChangedAccountOpen: ($, { open }) =>
      $.emit(AppHeaderEvents.ChangedAccountOpen({ open })),
    RequestedKeyCreation: ($, { name }) =>
      $.emit(AppHeaderEvents.RequestedKeyCreation({ name })),
    RequestedKeyRevocation: ($, { keyId }) =>
      $.emit(AppHeaderEvents.RequestedKeyRevocation({ keyId })),
    RequestedSignOut: ($) => $.emit(AppHeaderEvents.RequestedSignOut()),
    ChangedSidebarOpen: ($, { open }) => $.evolve({ sidebarOpen: open }),
    PressedSearch: ($) => $.evolve({ searched: true })
  },
  view: (h, model) =>
    SidebarProvider(h, {
      props: {},
      onEmit: {
        ChangedOpen: ({ open }) =>
          FrameMessage.ChangedSidebarOpen({ open }),
        ChangedMobileOpen: () => undefined
      },
      view: (sidebar) =>
        sidebar.wrapper(h.div).children(
          h.output
            .attr("data-testid", "sidebar-open")
            .children(model.sidebarOpen ? "expanded" : "collapsed"),
          h.output
            .attr("data-testid", "search-pressed")
            .children(model.searched ? "searched" : "not-searched"),
          AppHeader(h, {
            props: h.props,
            slots: {
              actions: h.button
                .attr("type", "button")
                .attr("data-testid", "search-action")
                .on("click", FrameMessage.PressedSearch())
                .children("Search")
            },
            onEmit: {
              RequestedOpenInbox: () => FrameMessage.RequestedOpenInbox(),
              ChangedAccountOpen: ({ open }) =>
                FrameMessage.ChangedAccountOpen({ open }),
              RequestedKeyCreation: ({ name }) =>
                FrameMessage.RequestedKeyCreation({ name }),
              RequestedKeyRevocation: ({ keyId }) =>
                FrameMessage.RequestedKeyRevocation({ keyId }),
              RequestedSignOut: () => FrameMessage.RequestedSignOut()
            }
          })
        )
    })
})

describe("AppHeader", () => {
  it.effect("shows the sidebar trigger, separator, inbox breadcrumb, action slot and account trigger", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Frame, baseProps)
      const header = Locator.tag("header")
      const trigger = HtmlLocator.role("button", {
        name: labels.toggleSidebar
      })
      const search = HtmlLocator.role("button", { name: "Search" })
      const accountTrigger = HtmlLocator.role("button", {
        name: accountLabels.open
      })
      const breadcrumb = HtmlLocator.role("navigation", {
        name: labels.breadcrumb
      })
      const currentPage = HtmlLocator.role("link", {
        name: labels.inbox
      })

      yield* play.expect(header).toExist()
      yield* play.expect(header).toHaveAttribute(
        "class",
        /review-desk-app-header/u
      )
      yield* play.expect(
        Locator.inside(header, trigger)
      ).toExist()
      yield* play.expect(trigger).toHaveAttribute(
        "aria-label",
        labels.toggleSidebar
      )
      yield* play.expect(trigger).toHaveAttribute("data-slot", "sidebar-trigger")
      yield* play.expect(trigger).toHaveAttribute("data-sidebar", "trigger")
      yield* play.expect(trigger).toHaveAttribute("type", "button")
      const triggerElement = play.root.get(trigger)
      expect(triggerElement._tag).toBe("Element")
      if (triggerElement._tag === "Element") {
        expect(triggerElement.attrs["aria-label"]).toBe(labels.toggleSidebar)
        expect(triggerElement.attrs["class"]).toContain(
          "review-desk-sidebar-trigger"
        )
      }
      yield* play.expect(
        Locator.inside(trigger, Locator.className("review-desk-sidebar-sr-only"))
      ).toHaveText(labels.toggleSidebarLabel)
      const triggerIcon = play.root.get(
        Locator.inside(trigger, Locator.tag("svg"))
      )
      expect(triggerIcon._tag).toBe("Element")
      if (triggerIcon._tag === "Element") {
        expect(triggerIcon.attrs["viewBox"]).toBe("0 0 24 24")
        expect(triggerIcon.attrs["aria-hidden"]).toBe("true")
      }

      yield* play.expect(
        Locator.attr("data-testid", "sidebar-open")
      ).toHaveText("expanded")
      yield* play.click(trigger)
      yield* play.expect(
        Locator.attr("data-testid", "sidebar-open")
      ).toHaveText("collapsed")
      yield* play.click(trigger)
      yield* play.expect(
        Locator.attr("data-testid", "sidebar-open")
      ).toHaveText("expanded")
      expect(play.root.emitted).toStrictEqual([])

      const separator = Locator.attr("data-slot", "separator")
      yield* play.expect(Locator.inside(header, separator)).toExist()
      yield* play.expect(separator).toHaveAttribute(
        "data-orientation",
        "vertical"
      )
      yield* play.expect(separator).toHaveAttribute(
        "class",
        /review-desk-app-header-separator/u
      )
      yield* play.expect(separator).toHaveAttribute("role", "separator")
      yield* play.expect(separator).toHaveAttribute(
        "aria-orientation",
        "vertical"
      )

      yield* play.expect(Locator.inside(header, breadcrumb)).toExist()
      yield* play.expect(
        Locator.inside(breadcrumb, Locator.attr("data-slot", "breadcrumb-list"))
      ).toExist()
      yield* play.expect(currentPage).toHaveAttribute(
        "data-slot",
        "breadcrumb-page"
      )
      yield* play.expect(currentPage).toHaveAttribute("aria-current", "page")
      yield* play.expect(currentPage).toHaveAttribute("aria-disabled", "true")
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.inbox })
      ).toHaveCount(0)

      yield* play.expect(Locator.inside(header, search)).toExist()
      yield* play.expect(
        Locator.attr("data-testid", "search-pressed")
      ).toHaveText("not-searched")
      yield* play.click(search)
      yield* play.expect(
        Locator.attr("data-testid", "search-pressed")
      ).toHaveText("searched")

      yield* play.expect(Locator.inside(header, accountTrigger)).toExist()
      yield* play.expect(accountTrigger).toHaveAttribute(
        "data-variant",
        "outline"
      )
      yield* play.expect(accountTrigger).toHaveAttribute(
        "data-slot",
        "dialog-trigger"
      )

      const headerText = Locator.textOf(play.root.get(header))
      const inboxAt = headerText.indexOf(labels.inbox)
      const searchAt = headerText.indexOf("Search")
      const accountAt = headerText.indexOf(accountLabels.open)
      expect(inboxAt).toBeGreaterThanOrEqual(0)
      expect(searchAt).toBeGreaterThan(inboxAt)
      expect(accountAt).toBeGreaterThan(searchAt)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the inbox link and the review title or id fallback in the review breadcrumb", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Frame,
        propsWith({
          screen: {
            name: "review",
            reviewId: "review-42",
            title: "Review 42 title"
          }
        })
      )
      const breadcrumb = HtmlLocator.role("navigation", {
        name: labels.breadcrumb
      })
      const inboxButton = HtmlLocator.role("button", {
        name: labels.inbox
      })
      const currentPage = HtmlLocator.role("link", {
        name: "Review 42 title"
      })

      yield* play.expect(inboxButton).toHaveAttribute("type", "button")
      yield* play.expect(inboxButton).toHaveAttribute(
        "data-slot",
        "breadcrumb-link"
      )
      yield* play.expect(inboxButton).toHaveAttribute(
        "class",
        /review-desk-app-header-inbox-link/u
      )
      const inboxElement = play.root.get(inboxButton)
      expect(inboxElement._tag).toBe("Element")
      if (inboxElement._tag === "Element") {
        expect(inboxElement.attrs["href"]).toBeUndefined()
      }
      yield* play.expect(currentPage).toExist()
      yield* play.expect(
        Locator.inside(breadcrumb, Locator.attr("data-slot", "breadcrumb-link"))
      ).toHaveCount(1)
      yield* play.expect(
        Locator.inside(
          breadcrumb,
          Locator.attr("data-slot", "breadcrumb-separator")
        )
      ).toHaveCount(1)

      yield* play.click(inboxButton)
      yield* play.expect(currentPage).toExist()

      play.root.setProps(
        propsWith({
          screen: { name: "review", reviewId: "review-99" }
        })
      )
      yield* play.expect(
        HtmlLocator.role("link", { name: "review-99" })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("link", { name: "Review 42 title" })
      ).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        AppHeaderEvents.RequestedOpenInbox()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("titles the decisions and submissions screens from the active labels", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Frame,
        propsWith({ screen: { name: "decisions" } })
      )

      yield* play.expect(
        HtmlLocator.role("link", { name: labels.decisions })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.inbox })
      ).toHaveCount(0)

      play.root.setProps(
        propsWith({ screen: { name: "submissions" } })
      )
      yield* play.expect(
        HtmlLocator.role("link", { name: labels.submissions })
      ).toExist()

      play.root.setProps(
        propsWith({
          screen: { name: "inbox" },
          labels: hungarianLabels
        })
      )
      yield* play.expect(
        HtmlLocator.role("button", { name: hungarianLabels.toggleSidebar })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("navigation", { name: hungarianLabels.breadcrumb })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("link", { name: hungarianLabels.inbox })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("link", { name: labels.inbox })
      ).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("opens the shared account dialog and forwards every account event", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Frame,
        propsWith({
          account: {
            labels: accountLabels,
            keys: [{ id: "key-1", name: "Extension" }]
          }
        })
      )
      const accountTrigger = HtmlLocator.role("button", {
        name: accountLabels.open
      })
      const dialog = HtmlLocator.role("dialog", { name: accountLabels.title })
      const keyName = HtmlLocator.label(accountLabels.keyName)
      const create = HtmlLocator.role("button", { name: accountLabels.create })
      const revoke = HtmlLocator.role("button", { name: accountLabels.revoke })
      const signOut = HtmlLocator.role("button", {
        name: accountLabels.signOut
      })
      const close = HtmlLocator.role("button", { name: accountLabels.close })

      yield* play.expect(dialog).toBeAbsent()
      yield* play.click(accountTrigger)
      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveAttribute("data-slot", "dialog-content")

      yield* play.type(keyName, "Header key")
      yield* play.click(create)
      yield* play.click(revoke)
      yield* play.click(signOut)
      yield* play.expect(dialog).toExist()
      yield* play.click(close)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(accountTrigger).toHaveAttribute("aria-expanded", "false")

      expect(play.root.emitted).toStrictEqual([
        AppHeaderEvents.ChangedAccountOpen({ open: true }),
        AppHeaderEvents.RequestedKeyCreation({ name: "Header key" }),
        AppHeaderEvents.RequestedKeyRevocation({ keyId: "key-1" }),
        AppHeaderEvents.RequestedSignOut(),
        AppHeaderEvents.ChangedAccountOpen({ open: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
