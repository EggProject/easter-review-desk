import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { SidebarProvider } from "@easter-review-desk/ui-sidebar/sidebar"
import {
  NavIssues,
  NavIssuesEvents,
  NavIssuesProps,
  NavMain,
  NavMainEvents,
  NavMainProps
} from "../src/nav-main.ts"

const NavMainFrameProps = Schema.Struct({
  navigation: NavMainProps,
  open: Schema.Boolean
})

const NavMainFrame = Html.component({
  name: "NavMainFrame",
  props: NavMainFrameProps,
  model: Schema.Null,
  message: NavMainEvents,
  events: NavMainEvents
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) =>
    SidebarProvider(h, {
      props: { open: h.props.open },
      view: (sidebar) =>
        sidebar
          .wrapper(h.div)
          .children(
            NavMain(h, {
              props: h.props.navigation,
              onEmit: {
                RequestedScreen: ({ screen }) =>
                  NavMainEvents.RequestedScreen({ screen })
              }
            })
          )
    })
})

const NavIssuesFrameProps = Schema.Struct({
  issues: NavIssuesProps,
  open: Schema.Boolean
})

const NavIssuesFrame = Html.component({
  name: "NavIssuesFrame",
  props: NavIssuesFrameProps,
  model: Schema.Null,
  message: NavIssuesEvents,
  events: NavIssuesEvents
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) =>
    SidebarProvider(h, {
      props: { open: h.props.open },
      view: (sidebar) =>
        sidebar
          .wrapper(h.div)
          .children(
            NavIssues(h, {
              props: h.props.issues,
              onEmit: {
                RequestedIssue: ({ key }) =>
                  NavIssuesEvents.RequestedIssue({ key })
              }
            })
          )
    })
})

const hungarian: NavMainProps = {
  labels: {
    work: "Munka",
    inbox: "Várakozók",
    decisions: "Döntések",
    submissions: "Beküldések"
  },
  inbox: { active: true, badge: "4" },
  decisions: { active: false },
  submissions: { active: false, badge: "2" }
}

const english: NavMainProps = {
  labels: {
    work: "Work",
    inbox: "Inbox",
    decisions: "Decisions",
    submissions: "Submissions"
  },
  inbox: { active: false, badge: "1" },
  decisions: { active: true },
  submissions: { active: false }
}

const issues: NavIssuesProps = {
  labels: { issues: "Issue-k" },
  issues: [
    {
      key: "SHOP-101",
      label: "SHOP-101 Kártya elrendezés",
      active: true,
      badge: "3"
    },
    {
      key: "SHOP-102",
      label: "SHOP-102",
      active: false
    }
  ]
}

describe("NavMain", () => {
  it.effect("renders the work group, icons, badges and active screen", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NavMainFrame, {
        navigation: hungarian,
        open: true
      })
      const group = Locator.attr("data-slot", "sidebar-group")
      const inbox = HtmlLocator.role("button", { name: "Várakozók" })
      const decisions = HtmlLocator.role("button", { name: "Döntések" })
      const submissions = HtmlLocator.role("button", { name: "Beküldések" })

      yield* play.expect(group).toHaveAttributes({
        class: /review-desk-nav-main/,
        "data-sidebar": "group",
        "data-slot": "sidebar-group"
      })
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-group-label"))
        .toHaveText("Munka")
      yield* play.expect(inbox).toHaveAttributes({
        type: "button",
        "data-slot": "sidebar-menu-button",
        "data-sidebar": "menu-button",
        "data-active": ""
      })
      yield* play.expect(inbox).toHaveText("Várakozók")
      yield* play.expect(decisions).toHaveAttribute("data-active", false)
      yield* play.expect(submissions).toHaveAttribute("data-active", false)
      yield* play
        .expect(Locator.inside(inbox, Locator.attr("points", "22 12 16 12 14 15 10 15 8 12 2 12")))
        .toExist()
      yield* play
        .expect(Locator.inside(decisions, Locator.tag("path")))
        .toHaveCount(2)
      yield* play
        .expect(Locator.inside(submissions, Locator.attr("d", "M20.7 3.3 9.34 14.66")))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveCount(2)
      yield* play
        .expect(Locator.and(Locator.attr("data-slot", "sidebar-menu-badge"), Locator.text("4")))
        .toExist()
      yield* play
        .expect(Locator.and(Locator.attr("data-slot", "sidebar-menu-badge"), Locator.text("2")))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "tooltip-content")).toHaveCount(3)
      yield* play.expect(inbox).toHaveAttribute("data-trigger-disabled")

      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("requests the three screens from the navigation buttons", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NavMainFrame, {
        navigation: hungarian,
        open: true
      })

      yield* play.click(HtmlLocator.role("button", { name: "Döntések" }))
      yield* play.click(HtmlLocator.role("button", { name: "Beküldések" }))
      yield* play.click(HtmlLocator.role("button", { name: "Várakozók" }))

      expect(play.root.emitted).toStrictEqual([
        NavMainEvents.RequestedScreen({ screen: "decisions" }),
        NavMainEvents.RequestedScreen({ screen: "submissions" }),
        NavMainEvents.RequestedScreen({ screen: "inbox" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the label tooltip when the sidebar is collapsed", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NavMainFrame, {
        navigation: hungarian,
        open: false
      })
      const inbox = HtmlLocator.role("button", { name: "Várakozók" })
      const tooltip = Locator.attr("data-slot", "tooltip-content")
      const openTooltip = Locator.and(
        tooltip,
        Locator.attr("data-open")
      )

      yield* play.expect(inbox).toHaveAttribute("data-trigger-disabled", false)
      yield* play.expect(tooltip).toHaveCount(3)
      yield* play.focus(inbox)
      yield* play.expect(openTooltip).toHaveText("Várakozók")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("updates the labels and active item when the caller supplies new text", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NavMainFrame, {
        navigation: hungarian,
        open: true
      })

      yield* play.expect(HtmlLocator.role("button", { name: "Várakozók" }))
        .toHaveAttribute("data-active", "")
      play.root.setProps({ navigation: english, open: true })

      const inbox = HtmlLocator.role("button", { name: "Inbox" })
      const decisions = HtmlLocator.role("button", { name: "Decisions" })
      yield* play.expect(inbox).toHaveAttribute("data-active", false)
      yield* play.expect(decisions).toHaveAttribute("data-active", "")
      yield* play.expect(Locator.attr("data-slot", "sidebar-group-label"))
        .toHaveText("Work")
      yield* play.expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveCount(1)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("NavIssues", () => {
  it.effect("renders the issues group with active state, labels and badges", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NavIssuesFrame, {
        issues,
        open: true
      })
      const group = Locator.attr("data-slot", "sidebar-group")
      const menu = Locator.attr("data-slot", "sidebar-menu")
      const active = HtmlLocator.role("button", {
        name: "SHOP-101 Kártya elrendezés"
      })
      const inactive = HtmlLocator.role("button", { name: "SHOP-102" })

      yield* play.expect(group).toHaveAttributes({
        class: /review-desk-nav-issues/,
        "data-sidebar": "group",
        "data-slot": "sidebar-group"
      })
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-group-label"))
        .toHaveText("Issue-k")
      yield* play.expect(menu).toHaveAttribute(
        "class",
        /review-desk-nav-issues-menu/
      )
      yield* play.expect(active).toHaveAttributes({
        type: "button",
        "data-slot": "sidebar-menu-button",
        "data-active": ""
      })
      yield* play.expect(inactive).toHaveAttribute("data-active", false)
      yield* play
        .expect(Locator.inside(active, Locator.className("review-desk-nav-label")))
        .toHaveText("SHOP-101 Kártya elrendezés")
      yield* play
        .expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveText("3")
      yield* play.expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveCount(1)

      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports the pressed issue and keeps an empty list valid", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NavIssuesFrame, {
        issues,
        open: true
      })

      yield* play.click(
        HtmlLocator.role("button", { name: "SHOP-101 Kártya elrendezés" })
      )
      yield* play.click(HtmlLocator.role("button", { name: "SHOP-102" }))

      expect(play.root.emitted).toStrictEqual([
        NavIssuesEvents.RequestedIssue({ key: "SHOP-101" }),
        NavIssuesEvents.RequestedIssue({ key: "SHOP-102" })
      ])

      const empty = yield* HtmlPlay.make(NavIssuesFrame, {
        issues: { labels: { issues: "Issues" }, issues: [] },
        open: true
      })
      yield* empty.expect(Locator.attr("data-slot", "sidebar-group-label"))
        .toHaveText("Issues")
      yield* empty.expect(Locator.attr("data-slot", "sidebar-menu-item"))
        .toHaveCount(0)
      yield* empty.expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
