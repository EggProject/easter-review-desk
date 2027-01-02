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
  CommandPalette,
  CommandPaletteEvents
} from "../src/command-palette.ts"
import type {
  CommandPaletteDecision,
  CommandPaletteDestination,
  CommandPaletteReview
} from "../src/command-palette.ts"

const words = {
  en: {
    openPalette: "Open palette",
    title: "Command palette",
    description: "Search commands",
    placeholder: "Type a command",
    list: "Suggestions",
    empty: "No results",
    items: "Results",
    waiting: "Waiting for you",
    decisionsGroup: "Matching decisions",
    jump: "Jump to",
    inbox: "Inbox",
    decisionsDestination: "Decisions",
    submissions: "Submissions",
    approve: "Approve"
  },
  hu: {
    openPalette: "Parancspaletta megnyitása",
    title: "Parancspaletta",
    description: "Parancsok keresése",
    placeholder: "Írj be egy parancsot",
    list: "Javaslatok",
    empty: "Nincs találat",
    items: "Találatok",
    waiting: "Rád vár",
    decisionsGroup: "Egyező döntések",
    jump: "Ugrás",
    inbox: "Beérkező",
    decisionsDestination: "Döntések",
    submissions: "Beküldések",
    approve: "Jóváhagyás"
  }
} as const

const Language = Schema.Literals(["en", "hu"])
type Language = typeof Language.Type

const toggleLanguage = (language: Language): Language =>
  language === "en" ? "hu" : "en"

const waitingReviews: ReadonlyArray<CommandPaletteReview> = [
  { id: "r1", title: "Alpha waiting" },
  { id: "r2", title: "Beta waiting" }
]

const allReviews: ReadonlyArray<CommandPaletteReview> = [
  ...waitingReviews,
  { id: "r3", title: "Gamma archived" }
]

const HarnessModel = Schema.Struct({
  open: Schema.Boolean,
  query: Schema.String,
  picked: Schema.String,
  lastReason: Schema.String,
  language: Language
})
type HarnessModel = typeof HarnessModel.Type

const HarnessMessage = UiSchema.TaggedEnum({
  ClickedOpenPalette: {},
  PaletteQueryChanged: { query: Schema.String },
  PaletteOpenRequested: { open: Schema.Boolean },
  PaletteCloseRequested: { reason: DialogDismissReason },
  PalettePickedReview: { reviewId: Schema.NonEmptyString },
  PalettePickedDecision: { decisionId: Schema.NonEmptyString },
  PalettePickedDestination: { destination: Schema.NonEmptyString },
  ToggledLanguage: {}
})

const Harness = Html.component({
  name: "CommandPaletteHarness",
  model: HarnessModel,
  message: HarnessMessage,
  events: CommandPaletteEvents
}).make({
  init: (): HarnessModel => ({
    open: false,
    query: "",
    picked: "",
    lastReason: "",
    language: "en"
  }),
  update: {
    ClickedOpenPalette: ($) => $.evolve({ open: true, query: "" }),
    PaletteQueryChanged: ($, { query }) =>
      $.evolve({ query }).emit(CommandPaletteEvents.QueryChanged({ query })),
    PaletteOpenRequested: ($, { open }) =>
      $.evolve({
        open,
        query: open ? $.model.query : ""
      }).emit(CommandPaletteEvents.RequestedOpenChange({ open })),
    PaletteCloseRequested: ($, { reason }) =>
      $.evolve({
        open: false,
        query: "",
        lastReason: reason
      }).emit(CommandPaletteEvents.RequestedClose({ reason })),
    PalettePickedReview: ($, { reviewId }) =>
      $.evolve({
        open: false,
        query: "",
        picked: reviewId
      }).emit(CommandPaletteEvents.PickedReview({ reviewId })),
    PalettePickedDecision: ($, { decisionId }) =>
      $.evolve({
        open: false,
        query: "",
        picked: "decisions"
      }).emit(CommandPaletteEvents.PickedDecision({ decisionId })),
    PalettePickedDestination: ($, { destination }) =>
      $.evolve({
        open: false,
        query: "",
        picked: destination
      }).emit(CommandPaletteEvents.PickedDestination({ destination })),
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
    const searching = model.query.trim().length > 0
    const needle = model.query.trim().toLowerCase()
    const reviews = searching
      ? allReviews.filter((review) =>
          review.title.toLowerCase().includes(needle)
        )
      : waitingReviews
    const decisions: ReadonlyArray<CommandPaletteDecision> = searching
      ? [
          { id: "d1", label: labels.approve, reviewTitle: "Alpha waiting" }
        ].filter((decision) =>
          (decision.id + " " + decision.label + " " + decision.reviewTitle)
            .toLowerCase()
            .includes(needle)
        )
      : []
    const destinations: ReadonlyArray<CommandPaletteDestination> = [
      { value: "inbox", label: labels.inbox },
      { value: "decisions", label: labels.decisionsDestination },
      { value: "submissions", label: labels.submissions }
    ]
    return h.div.children(
      h.button
        .attr("type", "button")
        .attr("data-role", "open-palette")
        .on("click", HarnessMessage.ClickedOpenPalette())
        .children(labels.openPalette),
      h.p.attr("data-role", "picked").children(model.picked),
      h.p.attr("data-role", "close-reason").children(model.lastReason),
      CommandPalette(h, {
        props: {
          open: model.open,
          paletteKey: "k",
          labels: {
            title: labels.title,
            description: labels.description,
            placeholder: labels.placeholder,
            list: labels.list,
            empty: labels.empty,
            items: labels.items,
            waiting: labels.waiting,
            decisions: labels.decisionsGroup,
            jump: labels.jump
          },
          reviews,
          decisions,
          destinations
        },
        onEmit: {
          QueryChanged: ({ query }) =>
            HarnessMessage.PaletteQueryChanged({ query }),
          RequestedOpenChange: ({ open }) =>
            HarnessMessage.PaletteOpenRequested({ open }),
          RequestedClose: ({ reason }) =>
            HarnessMessage.PaletteCloseRequested({ reason }),
          PickedReview: ({ reviewId }) =>
            HarnessMessage.PalettePickedReview({ reviewId }),
          PickedDecision: ({ decisionId }) =>
            HarnessMessage.PalettePickedDecision({ decisionId }),
          PickedDestination: ({ destination }) =>
            HarnessMessage.PalettePickedDestination({ destination }),
          Settled: () => undefined
        }
      })
    )
  }
})

const TestLayers = Layer.merge(TestHost.layer(), TestGlobalEvents.layer)

describe("CommandPalette", () => {
  it.effect(
    "shows waiting reviews and destinations, searches, and picks a decision",
    () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Harness, {})
        const labels = words.en
        const dialog = HtmlLocator.role("dialog", { name: labels.title })
        const openButton = Locator.attr("data-role", "open-palette")
        const input = HtmlLocator.role("combobox")
        const list = Locator.attr("data-slot", "command-list")
        const confirmOption = HtmlLocator.role("option", {
          name: "d1 " + labels.approve + " Alpha waiting"
        })

        yield* play.expect(dialog).toBeAbsent()
        yield* play.click(openButton)
        yield* play.expect(dialog).toExist()
        yield* play
          .expect(dialog)
          .toHaveAttribute("data-slot", "dialog-content")
        yield* play
          .expect(Locator.attr("data-slot", "command-dialog"))
          .toExist()
        yield* play
          .expect(Locator.attr("data-slot", "dialog-overlay"))
          .toExist()
        yield* play
          .expect(Locator.attr("data-slot", "dialog-title"))
          .toHaveText(labels.title)
        yield* play
          .expect(Locator.attr("data-slot", "dialog-description"))
          .toHaveText(labels.description)
        yield* play.expect(input).toHaveAttributes({
          "data-slot": "command-input",
          placeholder: labels.placeholder
        })
        yield* play.expect(input).toHaveValue("")
        yield* play
          .expect(list)
          .toHaveAttribute("aria-label", labels.list)
        yield* play.expect(Locator.text(labels.waiting)).toExist()
        yield* play.expect(Locator.text(labels.jump)).toExist()
        yield* play
          .expect(HtmlLocator.role("option", { name: "Alpha waiting" }))
          .toExist()
        yield* play
          .expect(HtmlLocator.role("option", { name: "Beta waiting" }))
          .toExist()
        yield* play
          .expect(HtmlLocator.role("option", { name: "Gamma archived" }))
          .toBeAbsent()
        yield* play
          .expect(HtmlLocator.role("option", { name: labels.inbox }))
          .toExist()
        yield* play
          .expect(
            HtmlLocator.role("option", {
              name: labels.decisionsDestination
            })
          )
          .toExist()
        yield* play
          .expect(HtmlLocator.role("option", { name: labels.submissions }))
          .toExist()
        yield* play.expect(confirmOption).toBeAbsent()
        yield* play.expect(Locator.text(labels.decisionsGroup)).toBeAbsent()

        yield* play.type(input, "zzz")
        yield* play.expect(input).toHaveValue("zzz")
        yield* play.expect(Locator.text(labels.empty)).toExist()
        yield* play.expect(Locator.text(labels.waiting)).toBeAbsent()

        yield* play.type(input, "approve")
        yield* play.expect(Locator.text(labels.decisionsGroup)).toExist()
        yield* play.expect(confirmOption).toExist()
        yield* play.click(confirmOption)
        yield* play.expect(dialog).toBeAbsent()
        yield* play
          .expect(Locator.attr("data-role", "picked"))
          .toHaveText("decisions")
        expect(play.root.emitted).toStrictEqual([
          CommandPaletteEvents.QueryChanged({ query: "zzz" }),
          CommandPaletteEvents.QueryChanged({ query: "approve" }),
          CommandPaletteEvents.PickedDecision({ decisionId: "d1" })
        ])

        yield* play.click(openButton)
        yield* play.expect(dialog).toExist()
        yield* play.expect(input).toHaveValue("")
        yield* play
          .expect(HtmlLocator.role("option", { name: "Alpha waiting" }))
          .toExist()
      }).pipe(Effect.scoped, Effect.provide(TestLayers))
  )

  it.effect("picks a review with Enter and a destination with a click", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const labels = words.en
      const dialog = HtmlLocator.role("dialog", { name: labels.title })
      const openButton = Locator.attr("data-role", "open-palette")
      const input = HtmlLocator.role("combobox")
      const picked = Locator.attr("data-role", "picked")

      yield* play.click(openButton)
      yield* play.focus(input)
      yield* play.type(input, "beta")
      yield* play
        .expect(HtmlLocator.role("option", { name: "Beta waiting" }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("option", { name: "Alpha waiting" }))
        .toBeAbsent()
      yield* play.keydown(input, "Enter")
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(picked).toHaveText("r2")
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.QueryChanged({ query: "beta" }),
        CommandPaletteEvents.PickedReview({ reviewId: "r2" })
      ])

      yield* play.click(openButton)
      yield* play.expect(input).toHaveValue("")
      const inboxOption = HtmlLocator.role("option", {
        name: labels.inbox
      })
      yield* play.expect(inboxOption).toExist()
      yield* play.click(inboxOption)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(picked).toHaveText("inbox")
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.QueryChanged({ query: "beta" }),
        CommandPaletteEvents.PickedReview({ reviewId: "r2" }),
        CommandPaletteEvents.PickedDestination({ destination: "inbox" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestLayers))
  )

  it.effect("keeps the query until the outside press and clears it when reopened", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const labels = words.en
      const dialog = HtmlLocator.role("dialog", { name: labels.title })
      const openButton = Locator.attr("data-role", "open-palette")
      const input = HtmlLocator.role("combobox")
      const overlay = Locator.attr("data-slot", "dialog-overlay")

      yield* play.click(openButton)
      yield* play.focus(input)
      yield* play.type(input, "beta")
      yield* play.expect(dialog).toExist()
      yield* play.expect(input).toHaveValue("beta")
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.QueryChanged({ query: "beta" })
      ])

      yield* play.click(overlay)
      yield* play.expect(dialog).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-role", "close-reason"))
        .toHaveText("outside-press")
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.QueryChanged({ query: "beta" }),
        CommandPaletteEvents.RequestedClose({ reason: "outside-press" })
      ])

      yield* play.click(openButton)
      yield* play.expect(input).toHaveValue("")
    }).pipe(Effect.scoped, Effect.provide(TestLayers))
  )

  it.effect("toggles on Control or Command plus the palette key", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const labels = words.en
      const dialog = HtmlLocator.role("dialog", { name: labels.title })
      const openButton = Locator.attr("data-role", "open-palette")

      const opened = yield* TestGlobalEvents.fire("document", "keydown", {
        key: "k",
        ctrl: true,
        meta: false,
        alt: false
      })
      yield* TestHost.settle
      expect(opened).toBe(true)
      yield* play.expect(dialog).toExist()
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.RequestedOpenChange({ open: true })
      ])

      const withAlt = yield* TestGlobalEvents.fire("document", "keydown", {
        key: "k",
        ctrl: false,
        meta: true,
        alt: true
      })
      yield* TestHost.settle
      expect(withAlt).toBe(false)
      yield* play.expect(dialog).toExist()
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.RequestedOpenChange({ open: true })
      ])

      const closed = yield* TestGlobalEvents.fire("document", "keydown", {
        key: "K",
        ctrl: false,
        meta: true,
        alt: false
      })
      yield* TestHost.settle
      expect(closed).toBe(true)
      yield* play.expect(dialog).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.RequestedOpenChange({ open: true }),
        CommandPaletteEvents.RequestedOpenChange({ open: false })
      ])

      const other = yield* TestGlobalEvents.fire("document", "keydown", {
        key: "x",
        ctrl: true,
        meta: false,
        alt: false
      })
      yield* TestHost.settle
      expect(other).toBe(false)
      yield* play.expect(dialog).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.RequestedOpenChange({ open: true }),
        CommandPaletteEvents.RequestedOpenChange({ open: false })
      ])

      yield* play.click(openButton)
      yield* play.expect(dialog).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestLayers))
  )

  it.effect("updates translated labels while keeping the query and focus", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const openButton = Locator.attr("data-role", "open-palette")
      const input = HtmlLocator.role("combobox")

      yield* play.click(openButton)
      yield* play.focus(input)
      yield* play.type(input, "beta")
      yield* play
        .expect(HtmlLocator.role("option", { name: "Beta waiting" }))
        .toExist()

      yield* TestGlobalEvents.fire("document", "keydown", { key: "F2" })
      yield* TestHost.settle

      yield* play
        .expect(HtmlLocator.role("dialog", { name: words.hu.title }))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-title"))
        .toHaveText(words.hu.title)
      yield* play
        .expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(words.hu.description)
      yield* play
        .expect(input)
        .toHaveAttribute("placeholder", words.hu.placeholder)
      yield* play.expect(input).toHaveValue("beta")
      yield* play.expect(input).toBeFocused()
      yield* play
        .expect(HtmlLocator.role("option", { name: "Beta waiting" }))
        .toExist()
      expect(play.root.emitted).toStrictEqual([
        CommandPaletteEvents.QueryChanged({ query: "beta" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestLayers))
  )
})
