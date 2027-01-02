import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestGlobalEvents
} from "effect/ui/html/testing"
import { DialogDismissReason } from "effect/ui/kit"
import { Locator, TestHost } from "effect/ui/testing"
import {
  KeyboardHelp,
  KeyboardHelpEvents,
  KeyboardHelpShortcut
} from "../src/keyboard-help.ts"

const words = {
  en: {
    openButton: "Keyboard shortcuts",
    title: "Keyboard shortcuts",
    description: "Keys that move through the review desk",
    nextRow: "Next item",
    openShortcut: "Open the item",
    back: "Back",
    enter: "Enter",
    enterSymbol: "⏎"
  },
  hu: {
    openButton: "Billentyűparancsok",
    title: "Billentyűparancsok",
    description: "A Desk mozgatásának billentyűi",
    nextRow: "Következő tétel",
    openShortcut: "Tétel megnyitása",
    back: "Vissza",
    enter: "Bevitel",
    enterSymbol: "⏎"
  }
} as const

const Language = Schema.Literals(["en", "hu"])
type Language = typeof Language.Type

const toggleLanguage = (language: Language): Language =>
  language === "en" ? "hu" : "en"

const shortcutsFor = (
  language: Language
): ReadonlyArray<KeyboardHelpShortcut> => {
  const labels = words[language]
  return [
    { keys: "J / ↓", description: labels.nextRow },
    {
      keys: labels.enterSymbol,
      accessibleKeys: labels.enter,
      description: labels.openShortcut
    },
    { keys: "Escape", description: labels.back }
  ]
}

const HarnessModel = Schema.Struct({
  open: Schema.Boolean,
  language: Language,
  lastReason: Schema.String
})
type HarnessModel = typeof HarnessModel.Type

const HarnessMessage = UiSchema.TaggedEnum({
  ClickedOpenHelp: {},
  ClosedHelp: { reason: DialogDismissReason },
  ToggledLanguage: {}
})

const Harness = Html.component({
  name: "KeyboardHelpHarness",
  model: HarnessModel,
  message: HarnessMessage,
  events: KeyboardHelpEvents
}).make({
  init: (): HarnessModel => ({ open: false, language: "en", lastReason: "" }),
  update: {
    ClickedOpenHelp: ($) => $.evolve({ open: true }),
    ClosedHelp: ($, { reason }) =>
      $.evolve({ open: false, lastReason: reason }).emit(
        KeyboardHelpEvents.RequestedClose({ reason })
      ),
    ToggledLanguage: ($) =>
      $.evolve({ language: toggleLanguage($.model.language) })
  },
  subscriptions: () => [
    HtmlSubscription.onDocument("keydown", ({ key }) =>
      key === "F2" ? HarnessMessage.ToggledLanguage() : undefined
    )
  ],
  view: (h, model) => {
    const labels = words[model.language]
    return h.div.children(
      h.button
        .attr("type", "button")
        .attr("data-role", "open-help")
        .on("click", HarnessMessage.ClickedOpenHelp())
        .children(labels.openButton),
      h.p.attr("data-role", "close-reason").children(model.lastReason),
      KeyboardHelp(h, {
        props: {
          open: model.open,
          labels: {
            title: labels.title,
            description: labels.description
          },
          shortcuts: shortcutsFor(model.language)
        },
        onEmit: {
          RequestedClose: ({ reason }) => HarnessMessage.ClosedHelp({ reason }),
          Settled: () => undefined
        }
      })
    )
  }
})

describe("KeyboardHelp", () => {
  it.effect("renders the visible header and shared Kbd shortcut rows", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const labels = words.en
      const openButton = HtmlLocator.role("button", {
        name: labels.openButton
      })
      const dialog = HtmlLocator.role("dialog", { name: labels.title })

      yield* play.expect(dialog).toBeAbsent()
      yield* play.click(openButton)
      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveAttributes({
        "data-slot": "dialog-content",
        class: "review-desk-keyboard-help-content"
      })
      yield* play
        .expect(Locator.attr("data-slot", "dialog-overlay"))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "dialog-header")).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-title"))
        .toHaveText(labels.title)
      yield* play
        .expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(labels.description)
      yield* play
        .expect(Locator.attr("data-slot", "dialog-close"))
        .toBeAbsent()
      yield* play
        .expect(Locator.attr("class", "review-desk-keyboard-help-item"))
        .toHaveCount(3)
      yield* play.expect(Locator.attr("data-slot", "kbd")).toHaveCount(3)
      yield* play.expect(Locator.text(labels.nextRow)).toExist()
      yield* play.expect(Locator.text(labels.openShortcut)).toExist()
      yield* play.expect(Locator.text(labels.back)).toExist()
      yield* play
        .expect(Locator.text(labels.enterSymbol))
        .toHaveAttribute("aria-hidden", "true")
      yield* play
        .expect(Locator.attr("class", "review-desk-keyboard-help-sr-only"))
        .toHaveText(labels.enter)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), TestGlobalEvents.layer))
    )
  )

  it.effect("closes on an outside press with the kit reason", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const labels = words.en
      const openButton = HtmlLocator.role("button", {
        name: labels.openButton
      })
      const dialog = HtmlLocator.role("dialog", { name: labels.title })
      const overlay = Locator.attr("data-slot", "dialog-overlay")

      yield* play.click(openButton)
      yield* play.expect(dialog).toExist()

      yield* play.click(overlay)
      yield* play.expect(dialog).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-role", "close-reason"))
        .toHaveText("outside-press")
      expect(play.root.emitted).toStrictEqual([
        KeyboardHelpEvents.RequestedClose({ reason: "outside-press" })
      ])
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), TestGlobalEvents.layer))
    )
  )

  it.effect("updates the translated labels while the dialog stays open", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const openButton = HtmlLocator.role("button", {
        name: words.en.openButton
      })
      const englishDialog = HtmlLocator.role("dialog", {
        name: words.en.title
      })
      const hungarianDialog = HtmlLocator.role("dialog", {
        name: words.hu.title
      })

      yield* play.click(openButton)
      yield* play.expect(englishDialog).toExist()

      yield* TestGlobalEvents.fire("document", "keydown", { key: "F2" })
      yield* TestHost.settle
      yield* play.expect(englishDialog).toBeAbsent()
      yield* play.expect(hungarianDialog).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-title"))
        .toHaveText(words.hu.title)
      yield* play
        .expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(words.hu.description)
      yield* play.expect(Locator.text(words.hu.nextRow)).toExist()
      yield* play
        .expect(Locator.attr("class", "review-desk-keyboard-help-sr-only"))
        .toHaveText(words.hu.enter)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), TestGlobalEvents.layer))
    )
  )
})
