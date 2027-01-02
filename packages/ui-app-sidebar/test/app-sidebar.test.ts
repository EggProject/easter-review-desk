import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { SidebarProvider } from "@easter-review-desk/ui-sidebar/sidebar"
import {
  AppSidebar,
  AppSidebarEvents,
  AppSidebarProps
} from "../src/app-sidebar.ts"

const AppSidebarFrame = Html.component({
  name: "AppSidebarFrame",
  props: AppSidebarProps,
  model: Schema.Null,
  message: AppSidebarEvents,
  events: AppSidebarEvents
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) =>
    SidebarProvider(h, {
      props: {},
      view: (sidebar) =>
        sidebar
          .wrapper(h.div)
          .children(
            AppSidebar(h, {
              props: h.props,
              onEmit: {
                RequestedScreen: ({ screen }) =>
                  AppSidebarEvents.RequestedScreen({ screen }),
                RequestedIssue: ({ key }) =>
                  AppSidebarEvents.RequestedIssue({ key }),
                RequestedModeChange: ({ mode }) =>
                  AppSidebarEvents.RequestedModeChange({ mode }),
                RequestedLanguageChange: ({ language }) =>
                  AppSidebarEvents.RequestedLanguageChange({ language }),
                RequestedPermission: () =>
                  AppSidebarEvents.RequestedPermission(),
                RequestedHelp: () => AppSidebarEvents.RequestedHelp()
              }
            })
          )
    })
})

const images = {
  logo: "/logo.svg",
  inverseLogo: "/logo-inverse.svg",
  mark: "/mark.svg"
}

const hungarian: AppSidebarProps = {
  images,
  labels: {
    brand: "Review Desk",
    sessions: ["3", " session küld tételt"],
    keys: "Billentyűk",
    toggleSidebar: "Oldalsáv nyitása és zárása",
    sidebar: "Oldalsáv",
    mobileSidebar: "Az oldalsáv mobilnézetben."
  },
  navigation: {
    labels: {
      work: "Munka",
      inbox: "Várakozók",
      decisions: "Döntések",
      submissions: "Beküldések"
    },
    inbox: { active: true, badge: "2" },
    decisions: { active: false },
    submissions: { active: false, badge: "1" }
  },
  issues: {
    labels: { issues: "Issue-k" },
    issues: [
      {
        key: "SHOP-101",
        label: "SHOP-101 Kártya elrendezés",
        active: true,
        badge: "3"
      }
    ]
  },
  themeSwitcher: {
    mode: "light",
    language: "hu",
    saving: false,
    labels: {
      mode: "Mód",
      light: "Világos",
      dark: "Sötét",
      system: "Rendszer",
      language: "Nyelv",
      languageNames: { hu: "Magyar", en: "English" }
    }
  },
  notifications: {
    visible: true,
    label: "Értesítések engedélyezése"
  }
}

const english: AppSidebarProps = {
  images,
  labels: {
    brand: "Review Desk",
    sessions: ["3", " sessions send items"],
    keys: "Keyboard shortcuts",
    toggleSidebar: "Toggle sidebar",
    sidebar: "Sidebar",
    mobileSidebar: "Sidebar on mobile."
  },
  navigation: {
    labels: {
      work: "Work",
      inbox: "Inbox",
      decisions: "Decisions",
      submissions: "Submissions"
    },
    inbox: { active: false, badge: "2" },
    decisions: { active: true },
    submissions: { active: false }
  },
  issues: {
    labels: { issues: "Issues" },
    issues: [
      {
        key: "SHOP-101",
        label: "SHOP-101 Card layout",
        active: false,
        badge: "3"
      }
    ]
  },
  themeSwitcher: {
    mode: "dark",
    language: "en",
    saving: false,
    labels: {
      mode: "Mode",
      light: "Light",
      dark: "Dark",
      system: "System",
      language: "Language",
      languageNames: { hu: "Magyar", en: "English" }
    }
  },
  notifications: {
    visible: true,
    label: "Enable notifications"
  }
}

describe("AppSidebar", () => {
  it.effect("renders the icon sidebar with logo, sessions, navigation, theme, help and notifications", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AppSidebarFrame, hungarian)
      const sidebar = Locator.attr("data-slot", "sidebar")
      const brand = HtmlLocator.role("img", { name: "Review Desk" })
      const wordmark = Locator.className("review-desk-app-sidebar-wordmark")
      const mark = Locator.className("review-desk-app-sidebar-mark")
      const footer = Locator.attr("data-slot", "sidebar-footer")
      const help = HtmlLocator.role("button", { name: "Billentyűk" })
      const notifications = HtmlLocator.role("button", {
        name: "Értesítések engedélyezése"
      })

      yield* play.expect(sidebar).toHaveAttributes({
        "data-state": "expanded",
        "data-collapsible": "",
        "data-variant": "sidebar",
        "data-side": "left",
        "data-slot": "sidebar"
      })
      yield* play.expect(Locator.attr("data-slot", "sidebar-content")).toExist()
      yield* play.expect(brand).toHaveAttribute(
        "class",
        /review-desk-app-sidebar-brand/
      )
      yield* play.expect(wordmark).toHaveAttributes({
        "aria-hidden": "true",
        viewBox: "0 0 538 128"
      })
      yield* play.expect(Locator.inside(brand, Locator.className("review-desk-logo-normal")))
        .toHaveAttribute("href", images.logo)
      yield* play.expect(Locator.inside(brand, Locator.className("review-desk-logo-inverse")))
        .toHaveAttribute("href", images.inverseLogo)
      yield* play.expect(mark).toHaveAttributes({
        "aria-hidden": "true",
        viewBox: "0 0 128 128"
      })
      yield* play.expect(Locator.inside(mark, Locator.attr("href", images.mark)))
        .toHaveAttributes({ width: "100%", height: "100%" })
      yield* play.expect(Locator.className("review-desk-app-sidebar-sessions"))
        .toHaveText("3 session küld tételt")

      yield* play.expect(Locator.and(
        Locator.attr("data-slot", "sidebar-group-label"),
        Locator.text("Munka")
      )).toExist()
      yield* play.expect(Locator.and(
        Locator.attr("data-slot", "sidebar-group-label"),
        Locator.text("Issue-k")
      )).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Várakozók" })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: "SHOP-101 Kártya elrendezés" })
      ).toExist()
      yield* play.expect(Locator.attr("data-slot", "sidebar-menu-badge"))
        .toHaveCount(3)

      yield* play.expect(footer).toHaveAttribute(
        "class",
        /review-desk-app-sidebar-footer/
      )
      yield* play.expect(HtmlLocator.role("group", { name: "Mód" })).toExist()
      yield* play.expect(
        HtmlLocator.role("combobox", { name: "Nyelv" })
      ).toExist()
      yield* play.expect(help).toHaveAttributes({
        type: "button",
        "data-slot": "button",
        "data-variant": "ghost"
      })
      yield* play.expect(help).toHaveAttribute(
        "class",
        /review-desk-app-sidebar-help/
      )
      yield* play.expect(notifications).toHaveAttributes({
        type: "button",
        "data-slot": "button",
        "data-variant": "outline"
      })
      yield* play.expect(notifications).toHaveAttribute(
        "class",
        /review-desk-enable-notifications/
      )

      yield* play.expect(Locator.attr("data-slot", "sidebar-rail"))
        .toHaveAttributes({
          "aria-label": "Oldalsáv nyitása és zárása",
          title: "Oldalsáv nyitása és zárása",
          tabindex: "-1"
        })
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("forwards every sidebar control intent to the parent", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AppSidebarFrame, hungarian)

      yield* play.click(HtmlLocator.role("button", { name: "Várakozók" }))
      yield* play.click(
        HtmlLocator.role("button", { name: "SHOP-101 Kártya elrendezés" })
      )
      yield* play.click(HtmlLocator.role("button", { name: "Sötét" }))
      yield* play.click(HtmlLocator.role("combobox", { name: "Nyelv" }))
      yield* play.click(HtmlLocator.role("option", { name: "English" }))
      yield* play.click(HtmlLocator.role("button", { name: "Billentyűk" }))
      yield* play.click(
        HtmlLocator.role("button", { name: "Értesítések engedélyezése" })
      )

      expect(play.root.emitted).toStrictEqual([
        AppSidebarEvents.RequestedScreen({ screen: "inbox" }),
        AppSidebarEvents.RequestedIssue({ key: "SHOP-101" }),
        AppSidebarEvents.RequestedModeChange({ mode: "dark" }),
        AppSidebarEvents.RequestedLanguageChange({ language: "en" }),
        AppSidebarEvents.RequestedHelp(),
        AppSidebarEvents.RequestedPermission()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("updates every label for the active language and hides a closed notification request", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AppSidebarFrame, hungarian)

      play.root.setProps(english)
      yield* play.expect(Locator.className("review-desk-app-sidebar-sessions"))
        .toHaveText("3 sessions send items")
      yield* play.expect(HtmlLocator.role("button", { name: "Inbox" }))
        .toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Decisions" }))
        .toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Submissions" }))
        .toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: "SHOP-101 Card layout" })
      ).toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "Mode" })).toExist()
      yield* play.expect(
        HtmlLocator.role("combobox", { name: "Language" })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Keyboard shortcuts" })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Enable notifications" })
      ).toExist()
      yield* play.expect(Locator.attr("data-slot", "sidebar-rail"))
        .toHaveAttributes({
          "aria-label": "Toggle sidebar",
          title: "Toggle sidebar"
        })

      play.root.setProps({
        ...english,
        notifications: { visible: false, label: "Enable notifications" }
      })
      yield* play
        .expect(
          HtmlLocator.role("button", { name: "Enable notifications" })
        )
        .toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Keyboard shortcuts" })
      ).toExist()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
