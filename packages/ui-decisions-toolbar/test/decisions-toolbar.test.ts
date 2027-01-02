import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { FocusGroupInput } from "@easter-review-desk/ui-input-group/input-group"
import { Locator, TestHost } from "effect/ui/testing"
import {
  DecisionsFilter,
  DecisionsToolbar,
  DecisionsToolbarEvents
} from "../src/decisions-toolbar.ts"
import type {
  DecisionsIssueOption,
  DecisionsToolbarLabels,
  DecisionsToolbarSelect
} from "../src/decisions-toolbar.ts"

const labels: DecisionsToolbarLabels = {
  search: "Search decisions",
  issue: "Issue",
  allIssues: "All issues",
  outcome: "Outcome",
  all: "All",
  accepted: "Accepted",
  changes: "With changes",
  rejected: "Rejected"
}

const issues: ReadonlyArray<DecisionsIssueOption> = [
  { value: "SHOP-101", label: "SHOP-101 · Card layout" },
  { value: "SHOP-102", label: "SHOP-102 · Delivery" }
]

const initialFilter: DecisionsFilter = {
  query: "",
  issue: "all",
  outcome: "all"
}

const HarnessProps = Schema.Struct({
  initialFilter: DecisionsFilter,
  issues: Schema.Array(Schema.Struct({
    value: Schema.String,
    label: Schema.String
  })),
  labels: Schema.Struct({
    search: Schema.NonEmptyString,
    issue: Schema.NonEmptyString,
    allIssues: Schema.NonEmptyString,
    outcome: Schema.NonEmptyString,
    all: Schema.NonEmptyString,
    accepted: Schema.NonEmptyString,
    changes: Schema.NonEmptyString,
    rejected: Schema.NonEmptyString
  }),
  select: Schema.optional(Schema.Struct({
    sideOffset: Schema.optional(Schema.Number),
    alignOffset: Schema.optional(Schema.Number),
    alignItemWithTrigger: Schema.optional(Schema.Boolean)
  }))
})
type HarnessProps = typeof HarnessProps.Type

const Harness = Html.component({
  name: "DecisionsToolbarHarness",
  props: HarnessProps,
  model: Schema.Struct({ filter: DecisionsFilter }),
  message: DecisionsToolbarEvents,
  events: DecisionsToolbarEvents
}).make({
  init: ($) => ({ filter: $.props.initialFilter }),
  update: {
    ChangedQuery: ($, { query }) =>
      $.evolve({
        filter: { ...$.model.filter, query }
      }).emit(DecisionsToolbarEvents.ChangedQuery({ query })),
    ChangedIssue: ($, { issue }) =>
      $.evolve({
        filter: { ...$.model.filter, issue }
      }).emit(DecisionsToolbarEvents.ChangedIssue({ issue })),
    ChangedOutcome: ($, { outcome }) =>
      $.evolve({
        filter: { ...$.model.filter, outcome }
      }).emit(DecisionsToolbarEvents.ChangedOutcome({ outcome }))
  },
  view: (h, model) =>
    DecisionsToolbar(h, {
      props: {
        filter: model.filter,
        issues: h.props.issues,
        labels: h.props.labels,
        ...(h.props.select === undefined
          ? {}
          : { select: h.props.select })
      },
      onEmit: {
        ChangedQuery: ({ query }) =>
          DecisionsToolbarEvents.ChangedQuery({ query }),
        ChangedIssue: ({ issue }) =>
          DecisionsToolbarEvents.ChangedIssue({ issue }),
        ChangedOutcome: ({ outcome }) =>
          DecisionsToolbarEvents.ChangedOutcome({ outcome })
      }
    })
})

const harnessProps = (
  extra: {
    readonly filter?: DecisionsFilter
    readonly labels?: DecisionsToolbarLabels
    readonly select?: DecisionsToolbarSelect
  } = {}
): HarnessProps => ({
  initialFilter: extra.filter ?? initialFilter,
  issues: [...issues],
  labels: extra.labels ?? labels,
  ...(extra.select === undefined ? {} : { select: extra.select })
})

const DecisionsToolbarRoute = Route.union({
  Home: Route.make("/"),
  Other: Route.make("/other")
})

const DecisionsToolbarRouteMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: DecisionsToolbarRoute }
})

const DecisionsToolbarRouteHost = Html.component({
  name: "DecisionsToolbarRouteHost",
  props: Schema.Struct({ route: DecisionsToolbarRoute }),
  model: Schema.Struct({ route: DecisionsToolbarRoute }),
  message: DecisionsToolbarRouteMessage
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route })
  },
  subscriptions: ({ model }) => [
    Router.subscription(DecisionsToolbarRoute, model.route, (route) =>
      DecisionsToolbarRouteMessage.ChangedRoute({ route }))
  ],
  view: (h, model) =>
    model.route._tag === "Home"
      ? Harness(h, {
          key: DecisionsToolbarRoute.printPath(model.route),
          props: harnessProps()
        })
      : h.p("Other page")
})

const routeTestLayer = () =>
  Router.memory({ routes: DecisionsToolbarRoute, url: "/" }).pipe(
    Layer.provideMerge(TestHost.layer())
  )

const searchbox = HtmlLocator.role("searchbox", { name: labels.search })
const issueTrigger = HtmlLocator.role("combobox", { name: labels.issue })
const outcomeGroup = HtmlLocator.role("group", { name: labels.outcome })
const addon = Locator.attr("data-slot", "input-group-addon")

describe("DecisionsToolbar", () => {
  it.effect("renders the search field, issue select and four outcome toggles", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, harnessProps())

      yield* play
        .expectMount(addon, FocusGroupInput({}))
      yield* play
        .expect(Locator.className("review-desk-decisions-toolbar"))
        .toExist()
      yield* play
        .expect(Locator.className("review-desk-decisions-toolbar-search"))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "input-group"))
        .toExist()
      yield* play
        .expect(addon)
        .toExist()
      yield* play
        .expect(Locator.inside(addon, Locator.tag("svg")))
        .toHaveAttributes({
          "aria-hidden": "true",
          viewBox: "0 0 24 24"
        })
      yield* play
        .expect(Locator.inside(addon, Locator.tag("svg")))
        .toHaveAttribute("class", /lucide lucide-search/u)
      yield* play
        .expect(
          Locator.inside(addon, Locator.tag("circle"))
        )
        .toHaveAttributes({
          cx: "11",
          cy: "11",
          r: "8"
        })
      yield* play
        .expect(
          Locator.inside(addon, Locator.tag("path"))
        )
        .toHaveAttribute("d", "m21 21-4.34-4.34")
      yield* play
        .expect(Locator.attr("data-slot", "field-label"))
        .toHaveAttribute("for", "decisions-query")
      yield* play
        .expect(Locator.attr("data-slot", "field-label"))
        .toHaveAttribute(
          "class",
          /review-desk-decisions-toolbar-sr-only/u
        )
      yield* play
        .expect(Locator.attr("data-slot", "field-label"))
        .toHaveText(labels.search)
      yield* play
        .expect(searchbox)
        .toHaveAttributes({
          id: "decisions-query",
          type: "search",
          placeholder: labels.search,
          "data-slot": "input-group-control",
          class: "review-desk-input review-desk-input-group-input"
        })
      yield* play
        .expect(searchbox)
        .toHaveValue("")
      yield* play
        .expect(issueTrigger)
        .toHaveAttributes({
          type: "button",
          "data-slot": "select-trigger"
        })
      yield* play
        .expect(issueTrigger)
        .toHaveAttribute("class", /review-desk-decisions-toolbar-issue-trigger/u)
      yield* play
        .expect(Locator.attr("data-slot", "select-value"))
        .toHaveText(labels.allIssues)
      yield* play
        .expect(
          Locator.className("review-desk-decisions-toolbar-issue")
        )
        .toExist()
      yield* play
        .expect(outcomeGroup)
        .toHaveAttributes({
          role: "group",
          "aria-label": labels.outcome,
          "data-slot": "toggle-group",
          "data-variant": "outline",
          "data-size": "sm"
        })
      yield* play
        .expect(outcomeGroup)
        .toHaveAttribute("class", /review-desk-decisions-toolbar-outcomes/u)

      for (const label of [
        labels.all,
        labels.accepted,
        labels.changes,
        labels.rejected
      ]) {
        yield* play
          .expect(HtmlLocator.role("button", { name: label }))
          .toExist()
      }

      yield* play
        .expect(HtmlLocator.role("button", { name: labels.all }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play
        .expect(
          HtmlLocator.role("button", { name: labels.rejected })
        )
        .toHaveAttribute("aria-pressed", "false")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("forwards the optional select configuration to the select", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          select: {
            sideOffset: 8,
            alignOffset: 2,
            alignItemWithTrigger: false
          }
        })
      )

      yield* play.click(issueTrigger)
      yield* play.expect(Locator.attr("data-slot", "select-content"))
        .toHaveAttribute("data-align-trigger", "false")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("edits and clears the query and reports each edit", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, harnessProps())

      yield* play.type(searchbox, "payment")
      yield* play.expect(searchbox).toHaveValue("payment")
      yield* play.type(searchbox, "")
      yield* play.expect(searchbox).toHaveValue("")

      expect(play.root.emitted).toStrictEqual([
        DecisionsToolbarEvents.ChangedQuery({ query: "payment" }),
        DecisionsToolbarEvents.ChangedQuery({ query: "" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens the issue select, picks an issue and closes on Escape", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, harnessProps())

      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )
      yield* play.click(issueTrigger)
      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      yield* play.expect(
        HtmlLocator.role("option", { name: labels.allIssues })
      ).toExist()
      const firstOption = HtmlLocator.role("option", {
        name: issues[0]?.label ?? ""
      })
      yield* play.expect(firstOption).toExist()
      yield* play.click(firstOption)
      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )
      yield* play.expect(Locator.attr("data-slot", "select-value"))
        .toHaveText(issues[0]?.label ?? "")

      yield* play.click(issueTrigger)
      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      yield* play.keydown(Locator.attr("data-slot", "select-content"), "Escape")
      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )

      expect(play.root.emitted).toStrictEqual([
        DecisionsToolbarEvents.ChangedIssue({ issue: "SHOP-101" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("closes the issue select without a report when the selected issue is picked again", () =>
    Effect.gen(function*() {
      const selectedLabel = issues[0]?.label ?? ""
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          filter: { ...initialFilter, issue: "SHOP-101" }
        })
      )

      yield* play.expect(Locator.attr("data-slot", "select-value"))
        .toHaveText(selectedLabel)
      yield* play.click(issueTrigger)
      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      yield* play.click(
        HtmlLocator.role("option", { name: selectedLabel })
      )
      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )
      yield* play.expect(Locator.attr("data-slot", "select-value"))
        .toHaveText(selectedLabel)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports outcome changes and ignores pressing the selected outcome", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, harnessProps())
      const all = HtmlLocator.role("button", { name: labels.all })
      const accepted = HtmlLocator.role("button", { name: labels.accepted })
      const changes = HtmlLocator.role("button", { name: labels.changes })

      yield* play.expect(all).toHaveAttribute("aria-pressed", "true")
      yield* play.click(changes)
      yield* play.expect(changes).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(all).toHaveAttribute("aria-pressed", "false")
      yield* play.click(changes)
      yield* play.expect(changes).toHaveAttribute("aria-pressed", "true")
      yield* play.click(accepted)
      yield* play.expect(accepted).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(changes).toHaveAttribute("aria-pressed", "false")

      expect(play.root.emitted).toStrictEqual([
        DecisionsToolbarEvents.ChangedOutcome({
          outcome: "accepted-with-changes"
        }),
        DecisionsToolbarEvents.ChangedOutcome({ outcome: "accepted" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("uses changed labels and keeps the current filter when they change", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, harnessProps())
      const translated: DecisionsToolbarLabels = {
        search: "Döntések keresése",
        issue: "Ügy",
        allIssues: "Minden ügy",
        outcome: "Eredmény",
        all: "Mind",
        accepted: "Elfogadva",
        changes: "Módosítással",
        rejected: "Elutasítva"
      }

      play.root.setProps({
        ...harnessProps({ labels: translated })
      })
      yield* play.expect(
        HtmlLocator.role("searchbox", { name: translated.search })
      ).toHaveAttribute("placeholder", translated.search)
      yield* play.expect(
        HtmlLocator.role("group", { name: translated.outcome })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: translated.changes })
      ).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(
        Locator.attr("data-slot", "select-value")
      ).toHaveText(translated.allIssues)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("closes the issue menu when returning to the page", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        DecisionsToolbarRouteHost,
        Router.props(DecisionsToolbarRoute)
      )

      yield* play.click(issueTrigger)
      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      const router = yield* Router.Router
      yield* router.push(DecisionsToolbarRoute.Other())
      yield* play.expect(Locator.text("Other page")).toExist()
      yield* router.back
      yield* play.expect(issueTrigger).toExist()
      yield* play.expect(issueTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )
    }).pipe(Effect.scoped, Effect.provide(routeTestLayer())))
})

describe("DecisionsToolbarEvents", () => {
  it("constructs the typed events with their fields", () => {
    expect(
      DecisionsToolbarEvents.ChangedQuery({ query: "card" })
    ).toStrictEqual({ _tag: "ChangedQuery", query: "card" })
    expect(
      DecisionsToolbarEvents.ChangedIssue({ issue: "SHOP-101" })
    ).toStrictEqual({ _tag: "ChangedIssue", issue: "SHOP-101" })
    expect(
      DecisionsToolbarEvents.ChangedOutcome({ outcome: "rejected" })
    ).toStrictEqual({ _tag: "ChangedOutcome", outcome: "rejected" })
  })
})
