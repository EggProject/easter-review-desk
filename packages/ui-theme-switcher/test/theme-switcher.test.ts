import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import {
  ThemeSwitcher,
  ThemeSwitcherEvents,
  ThemeSwitcherLabels,
  ThemeSwitcherMode
} from "../src/theme-switcher.ts"

const ThemeSwitcherHarnessProps = Schema.Struct({
  initialMode: ThemeSwitcherMode,
  initialLanguage: Language,
  saving: Schema.Boolean,
  labels: ThemeSwitcherLabels
})

const ThemeSwitcherHarness = Html.component({
  name: "ThemeSwitcherHarness",
  props: ThemeSwitcherHarnessProps,
  model: Schema.Struct({
    mode: ThemeSwitcherMode,
    language: Language
  }),
  message: ThemeSwitcherEvents,
  events: ThemeSwitcherEvents
}).make({
  init: ($) => ({
    mode: $.props.initialMode,
    language: $.props.initialLanguage
  }),
  update: {
    RequestedModeChange: ($, { mode }) =>
      $.evolve({ mode }).emit(
        ThemeSwitcherEvents.RequestedModeChange({ mode })
      ),
    RequestedLanguageChange: ($, { language }) =>
      $.evolve({ language }).emit(
        ThemeSwitcherEvents.RequestedLanguageChange({ language })
      )
  },
  view: (h, model) =>
    ThemeSwitcher(h, {
      props: {
        mode: model.mode,
        language: model.language,
        saving: h.props.saving,
        labels: h.props.labels
      },
      onEmit: {
        RequestedModeChange: ({ mode }) =>
          ThemeSwitcherEvents.RequestedModeChange({ mode }),
        RequestedLanguageChange: ({ language }) =>
          ThemeSwitcherEvents.RequestedLanguageChange({ language })
      }
    })
})

const hungarianLabels: ThemeSwitcherLabels = {
  mode: "Mód",
  light: "Világos",
  dark: "Sötét",
  system: "Rendszer",
  language: "Nyelv",
  languageNames: { hu: "Magyar", en: "English" }
}

const englishLabels: ThemeSwitcherLabels = {
  mode: "Mode",
  light: "Light",
  dark: "Dark",
  system: "System",
  language: "Language",
  languageNames: { hu: "Magyar", en: "English" }
}

const ThemeSwitcherRoute = Route.union({
  Home: Route.make("/"),
  Other: Route.make("/other")
})

const ThemeSwitcherRouteMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: ThemeSwitcherRoute }
})

const ThemeSwitcherRouteHost = Html.component({
  name: "ThemeSwitcherRouteHost",
  props: Schema.Struct({ route: ThemeSwitcherRoute }),
  model: Schema.Struct({ route: ThemeSwitcherRoute }),
  message: ThemeSwitcherRouteMessage
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route })
  },
  subscriptions: ({ model }) => [
    Router.subscription(ThemeSwitcherRoute, model.route, (route) =>
      ThemeSwitcherRouteMessage.ChangedRoute({ route }))
  ],
  view: (h, model) =>
    model.route._tag === "Home"
      ? ThemeSwitcherHarness(h, {
          key: ThemeSwitcherRoute.printPath(model.route),
          props: {
            initialMode: "light",
            initialLanguage: "hu",
            saving: false,
            labels: hungarianLabels
          }
        })
      : h.p("Other page")
})

const routeTestLayer = () =>
  Router.memory({ routes: ThemeSwitcherRoute, url: "/" }).pipe(
    Layer.provideMerge(TestHost.layer())
  )

describe("ThemeSwitcher", () => {
  it.effect("renders the Hungarian mode and language controls in order", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ThemeSwitcherHarness, {
        initialMode: "light",
        initialLanguage: "hu",
        saving: false,
        labels: hungarianLabels
      })
      const group = HtmlLocator.role("group", { name: "Mód" })
      const light = HtmlLocator.role("button", { name: "Világos" })
      const dark = HtmlLocator.role("button", { name: "Sötét" })
      const system = HtmlLocator.role("button", { name: "Rendszer" })
      const languageTrigger = HtmlLocator.role("combobox", { name: "Nyelv" })
      const value = Locator.attr("data-slot", "select-value")
      const text = play.root.text()

      yield* play.expect(Locator.attr("data-slot", "field-group"))
        .toHaveAttribute("class", /review-desk-theme-switcher/)
      yield* play.expect(Locator.attr("data-slot", "field")).toHaveCount(2)
      yield* play.expect(Locator.attr("data-slot", "field-label")).toHaveCount(2)
      yield* play.expect(group).toHaveAttribute(
        "class",
        /review-desk-theme-switcher-modes/
      )
      yield* play.expect(light).toHaveAttributes({
        type: "button",
        "data-slot": "toggle-group-item",
        "data-variant": "default",
        "data-size": "default",
        "aria-pressed": "true"
      })
      yield* play.expect(dark).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(system).toHaveAttribute("aria-pressed", "false")
      expect(text.indexOf("Világos")).toBeLessThan(text.indexOf("Sötét"))
      expect(text.indexOf("Sötét")).toBeLessThan(text.indexOf("Rendszer"))

      yield* play.expect(languageTrigger).toHaveAttributes({
        type: "button",
        role: "combobox",
        "data-slot": "select-trigger",
        "data-size": "default",
        "aria-expanded": "false"
      })
      yield* play.expect(languageTrigger).toHaveAttribute(
        "class",
        /review-desk-theme-switcher-language-trigger/
      )
      yield* play.expect(value).toHaveText("Magyar")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("switches mode and language, keeping the active language name and order", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ThemeSwitcherHarness, {
        initialMode: "light",
        initialLanguage: "hu",
        saving: false,
        labels: hungarianLabels
      })
      const light = HtmlLocator.role("button", { name: "Világos" })
      const dark = HtmlLocator.role("button", { name: "Sötét" })
      const languageTrigger = HtmlLocator.role("combobox", { name: "Nyelv" })
      const value = Locator.attr("data-slot", "select-value")
      const content = Locator.attr("data-slot", "select-content")

      yield* play.click(dark)
      yield* play.expect(dark).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(light).toHaveAttribute("aria-pressed", "false")

      yield* play.click(dark)
      yield* play.expect(dark).toHaveAttribute("aria-pressed", "true")
      expect(play.root.emitted).toStrictEqual([
        ThemeSwitcherEvents.RequestedModeChange({ mode: "dark" })
      ])

      yield* play.click(light)
      yield* play.expect(light).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(dark).toHaveAttribute("aria-pressed", "false")

      yield* play.click(languageTrigger)
      yield* play.expect(languageTrigger).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      yield* play.expect(content).toHaveAttribute("data-open")
      const options = play.root.all(HtmlLocator.role("option"))
      expect(options.map((option) => Locator.textOf(option))).toStrictEqual([
        "Magyar",
        "English"
      ])
      yield* play
        .expect(
          Locator.inside(
            HtmlLocator.role("option", { name: "Magyar" }),
            Locator.className("review-desk-select-indicator")
          )
        )
        .toExist()
      yield* play.expect(
        Locator.inside(
          HtmlLocator.role("option", { name: "English" }),
          Locator.className("review-desk-select-indicator")
        )
      ).toHaveCount(0)

      yield* play.click(HtmlLocator.role("option", { name: "English" }))
      yield* play.expect(languageTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )
      yield* play.expect(value).toHaveText("English")

      expect(play.root.emitted).toStrictEqual([
        ThemeSwitcherEvents.RequestedModeChange({ mode: "dark" }),
        ThemeSwitcherEvents.RequestedModeChange({ mode: "light" }),
        ThemeSwitcherEvents.RequestedLanguageChange({ language: "en" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("disables both controls while saving and updates the caller's labels", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ThemeSwitcherHarness, {
        initialMode: "system",
        initialLanguage: "en",
        saving: true,
        labels: hungarianLabels
      })
      const disabledFields = Locator.and(
        Locator.attr("data-slot", "field"),
        Locator.attr("data-disabled", "true")
      )

      yield* play.expect(disabledFields).toHaveCount(2)
      yield* play.expect(HtmlLocator.role("button", { name: "Világos" }))
        .toBeDisabled()
      yield* play.expect(HtmlLocator.role("button", { name: "Sötét" }))
        .toBeDisabled()
      yield* play.expect(HtmlLocator.role("button", { name: "Rendszer" }))
        .toBeDisabled()
      yield* play.expect(
        HtmlLocator.role("combobox", { name: "Nyelv" })
      ).toBeDisabled()

      play.root.setProps({
        initialMode: "system",
        initialLanguage: "en",
        saving: false,
        labels: englishLabels
      })
      yield* play.expect(disabledFields).toHaveCount(0)
      yield* play.expect(HtmlLocator.role("group", { name: "Mode" })).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Light" }))
        .toBeEnabled()
      yield* play.expect(HtmlLocator.role("button", { name: "Dark" }))
        .toBeEnabled()
      yield* play.expect(HtmlLocator.role("button", { name: "System" }))
        .toBeEnabled()
      const trigger = HtmlLocator.role("combobox", { name: "Language" })
      yield* play.expect(trigger).toBeEnabled()
      yield* play.expect(Locator.attr("data-slot", "select-value"))
        .toHaveText("English")
      yield* play.click(trigger)
      const options = play.root.all(HtmlLocator.role("option"))
      expect(options.map((option) => Locator.textOf(option))).toStrictEqual([
        "Magyar",
        "English"
      ])
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("closes the language menu when returning to the page", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        ThemeSwitcherRouteHost,
        Router.props(ThemeSwitcherRoute)
      )
      const languageTrigger = HtmlLocator.role("combobox", { name: "Nyelv" })

      yield* play.click(languageTrigger)
      yield* play.expect(languageTrigger).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      const router = yield* Router.Router
      yield* router.push(ThemeSwitcherRoute.Other())
      yield* play.expect(Locator.text("Other page")).toExist()
      yield* router.back
      yield* play.expect(languageTrigger).toExist()
      yield* play.expect(languageTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )
    }).pipe(Effect.scoped, Effect.provide(routeTestLayer()))
  )
})
