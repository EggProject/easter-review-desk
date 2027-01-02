import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  InboxFilter,
  InboxToolbar,
  InboxToolbarEvents
} from "../src/inbox-toolbar.ts"
import type { InboxToolbarLabels } from "../src/inbox-toolbar.ts"

const labels: InboxToolbarLabels = {
  search: "Search reviews",
  placeholder: "Search title, issue or session",
  waitingFor: "Waiting for",
  status: {
    user: "Waiting for you",
    agent: "Waiting for the agent"
  },
  all: "All reviews",
  group: "Group by",
  issue: "Issue",
  session: "Session",
  kind: "Type",
  none: "No grouping",
  sort: "Sort",
  oldest: "Oldest first",
  newest: "Newest first",
  clearIssue: "Clear issue filter",
  clearSession: "Clear session filter",
  kinds: {
    "before-after": "Before and after",
    "spec-vs-result": "Spec and result",
    "reference-vs-ours": "Reference and ours",
    single: "Single image",
    variants: "Variants",
    text: "Text",
    video: "Video",
    batch: "Batch",
    html: "HTML"
  }
}

interface FilterOverrides {
  readonly query?: string
  readonly kinds?: ReadonlyArray<InboxFilter["kinds"][number]>
  readonly issueKey?: string
  readonly sessionId?: string
  readonly scope?: InboxFilter["scope"]
  readonly groupBy?: InboxFilter["groupBy"]
  readonly order?: InboxFilter["order"]
}

const makeFilter = (overrides: FilterOverrides = {}): InboxFilter => ({
  query: overrides.query ?? "",
  kinds: overrides.kinds === undefined ? [] : [...overrides.kinds],
  ...(overrides.issueKey === undefined ? {} : { issueKey: overrides.issueKey }),
  ...(overrides.sessionId === undefined
    ? {}
    : { sessionId: overrides.sessionId }),
  scope: overrides.scope ?? "waiting-user",
  groupBy: overrides.groupBy ?? "issue",
  order: overrides.order ?? "oldest"
})

const clearIssueFilter = (filter: InboxFilter): InboxFilter => ({
  query: filter.query,
  kinds: filter.kinds,
  ...(filter.sessionId === undefined ? {} : { sessionId: filter.sessionId }),
  scope: filter.scope,
  groupBy: filter.groupBy,
  order: filter.order
})

const clearSessionFilter = (filter: InboxFilter): InboxFilter => ({
  query: filter.query,
  kinds: filter.kinds,
  ...(filter.issueKey === undefined ? {} : { issueKey: filter.issueKey }),
  scope: filter.scope,
  groupBy: filter.groupBy,
  order: filter.order
})

const HarnessProps = Schema.Struct({
  initialFilter: InboxFilter,
  searchFocusRequest: Schema.optional(Schema.Int)
})

const Harness = Html.component({
  name: "InboxToolbarHarness",
  props: HarnessProps,
  model: Schema.Struct({ filter: InboxFilter }),
  message: InboxToolbarEvents,
  events: InboxToolbarEvents
}).make({
  init: ($) => ({ filter: $.props.initialFilter }),
  update: {
    ChangedQuery: ($, { query }) =>
      $.set({ filter: { ...$.model.filter, query } })
        .emit(InboxToolbarEvents.ChangedQuery({ query })),
    ChangedKinds: ($, { kinds }) =>
      $.set({ filter: { ...$.model.filter, kinds } })
        .emit(InboxToolbarEvents.ChangedKinds({ kinds })),
    ChangedScope: ($, { scope }) =>
      $.set({ filter: { ...$.model.filter, scope } })
        .emit(InboxToolbarEvents.ChangedScope({ scope })),
    ChangedGroupBy: ($, { groupBy }) =>
      $.set({ filter: { ...$.model.filter, groupBy } })
        .emit(InboxToolbarEvents.ChangedGroupBy({ groupBy })),
    ChangedOrder: ($, { order }) =>
      $.set({ filter: { ...$.model.filter, order } })
        .emit(InboxToolbarEvents.ChangedOrder({ order })),
    ClearedIssueFilter: ($) =>
      $.set({ filter: clearIssueFilter($.model.filter) })
        .emit(InboxToolbarEvents.ClearedIssueFilter()),
    ClearedSessionFilter: ($) =>
      $.set({ filter: clearSessionFilter($.model.filter) })
        .emit(InboxToolbarEvents.ClearedSessionFilter())
  },
  view: (h, model) =>
    InboxToolbar(h, {
      props: {
        filter: model.filter,
        labels,
        ...(h.props.searchFocusRequest === undefined
          ? {}
          : { searchFocusRequest: h.props.searchFocusRequest })
      },
      onEmit: {
        ChangedQuery: ({ query }) =>
          InboxToolbarEvents.ChangedQuery({ query }),
        ChangedKinds: ({ kinds }) =>
          InboxToolbarEvents.ChangedKinds({ kinds }),
        ChangedScope: ({ scope }) =>
          InboxToolbarEvents.ChangedScope({ scope }),
        ChangedGroupBy: ({ groupBy }) =>
          InboxToolbarEvents.ChangedGroupBy({ groupBy }),
        ChangedOrder: ({ order }) =>
          InboxToolbarEvents.ChangedOrder({ order }),
        ClearedIssueFilter: () => InboxToolbarEvents.ClearedIssueFilter(),
        ClearedSessionFilter: () => InboxToolbarEvents.ClearedSessionFilter()
      }
    })
})

const InboxToolbarRoute = Route.union({
  Home: Route.make("/"),
  Other: Route.make("/other")
})

const InboxToolbarRouteMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: InboxToolbarRoute }
})

const InboxToolbarRouteHost = Html.component({
  name: "InboxToolbarRouteHost",
  props: Schema.Struct({ route: InboxToolbarRoute }),
  model: Schema.Struct({ route: InboxToolbarRoute }),
  message: InboxToolbarRouteMessage
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route })
  },
  subscriptions: ({ model }) => [
    Router.subscription(InboxToolbarRoute, model.route, (route) =>
      InboxToolbarRouteMessage.ChangedRoute({ route }))
  ],
  view: (h, model) =>
    model.route._tag === "Home"
      ? Harness(h, {
          key: InboxToolbarRoute.printPath(model.route),
          props: { initialFilter: makeFilter() }
        })
      : h.p("Other page")
})

const routeTestLayer = () =>
  Router.memory({ routes: InboxToolbarRoute, url: "/" }).pipe(
    Layer.provideMerge(TestHost.layer())
  )

const search = HtmlLocator.role("searchbox", { name: labels.search })
const scopeGroup = HtmlLocator.role("group", { name: labels.waitingFor })
const groupByGroup = HtmlLocator.role("group", { name: labels.group })
const sortGroup = HtmlLocator.role("group", { name: labels.sort })
const kindsTrigger = Locator.and(
  HtmlLocator.role("button", { name: labels.kind }),
  Locator.attr("aria-haspopup", "menu")
)
const scopeButton = (name: string) =>
  Locator.inside(
    scopeGroup,
    HtmlLocator.role("button", { name })
  )
const groupByButton = (name: string) =>
  Locator.inside(
    groupByGroup,
    HtmlLocator.role("button", { name })
  )
const sortButton = (name: string) =>
  Locator.inside(
    sortGroup,
    HtmlLocator.role("button", { name })
  )

describe("InboxToolbar", () => {
  it.effect("renders the search field, toggles and kind menu with the caller's labels", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialFilter: makeFilter()
      })

      yield* play.expect(Locator.className("review-desk-inbox-toolbar"))
        .toExist()
      yield* play.expect(search).toHaveValue("")
      yield* play.expect(search).toHaveAttributes({
        type: "search",
        placeholder: labels.placeholder,
        "data-slot": "input-group-control"
      })
      yield* play.expect(
        Locator.className("review-desk-inbox-toolbar-search-icon")
      ).toExist()

      const user = scopeButton(labels.status.user)
      const agent = scopeButton(labels.status.agent)
      const all = scopeButton(labels.all)
      yield* play.expect(user).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(agent).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(all).toHaveAttribute("aria-pressed", "false")

      const issue = groupByButton(labels.issue)
      yield* play.expect(issue).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(groupByButton(labels.session))
        .toHaveAttribute("aria-pressed", "false")
      yield* play.expect(groupByButton(labels.kind))
        .toHaveAttribute("aria-pressed", "false")
      yield* play.expect(groupByButton(labels.none))
        .toHaveAttribute("aria-pressed", "false")

      yield* play.expect(sortButton(labels.oldest))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(sortButton(labels.newest))
        .toHaveAttribute("aria-pressed", "false")

      yield* play.expect(kindsTrigger).toHaveAttributes({
        "aria-haspopup": "menu",
        "aria-expanded": "false"
      })
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.clearIssue })
      ).toHaveCount(0)
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.clearSession })
      ).toHaveCount(0)
      yield* play.expect(
        Locator.className("review-desk-inbox-toolbar-chips")
      ).toHaveCount(0)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports every toggle change, moves focus with arrows and ignores the pressed item", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialFilter: makeFilter()
      })
      const user = scopeButton(labels.status.user)
      const agent = scopeButton(labels.status.agent)
      const all = scopeButton(labels.all)

      yield* play.click(agent)
      yield* play.expect(agent).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(user).toHaveAttribute("aria-pressed", "false")

      yield* play.click(groupByButton(labels.session))
      yield* play.expect(groupByButton(labels.session))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(groupByButton(labels.issue))
        .toHaveAttribute("aria-pressed", "false")

      yield* play.click(sortButton(labels.newest))
      yield* play.expect(sortButton(labels.newest))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(sortButton(labels.oldest))
        .toHaveAttribute("aria-pressed", "false")

      yield* play.focus(user)
      yield* play.keydown(user, "ArrowRight")
      yield* play.expect(agent).toBeFocused()
      yield* play.keydown(agent, "End")
      yield* play.expect(all).toBeFocused()
      yield* play.keydown(all, "Home")
      yield* play.expect(user).toBeFocused()
      yield* play.expect(agent).toHaveAttribute("aria-pressed", "true")

      yield* play.click(user)
      yield* play.expect(user).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(agent).toHaveAttribute("aria-pressed", "false")

      yield* play.click(user)
      yield* play.expect(user).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(agent).toHaveAttribute("aria-pressed", "false")

      expect(play.root.emitted).toStrictEqual([
        InboxToolbarEvents.ChangedScope({ scope: "waiting-agent" }),
        InboxToolbarEvents.ChangedGroupBy({ groupBy: "session" }),
        InboxToolbarEvents.ChangedOrder({ order: "newest" }),
        InboxToolbarEvents.ChangedScope({ scope: "waiting-user" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the search value controlled and reports every edit", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialFilter: makeFilter({ query: "old" })
      })

      yield* play.expect(search).toHaveValue("old")
      yield* play.type(search, "layout")
      yield* play.expect(search).toHaveValue("layout")
      yield* play.type(search, "ui")
      yield* play.expect(search).toHaveValue("ui")

      expect(play.root.emitted).toStrictEqual([
        InboxToolbarEvents.ChangedQuery({ query: "layout" }),
        InboxToolbarEvents.ChangedQuery({ query: "ui" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("checks and unchecks kinds from the keyboard and keeps the menu open", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialFilter: makeFilter({ kinds: ["video"] })
      })
      const video = HtmlLocator.role("menuitemcheckbox", {
        name: labels.kinds.video
      })
      const single = HtmlLocator.role("menuitemcheckbox", {
        name: labels.kinds.single
      })

      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "false")
      yield* play.click(kindsTrigger)
      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(Locator.attr("data-slot", "dropdown-menu-content"))
        .toExist()
      yield* play.expect(video).toHaveAttribute("aria-checked", "true")
      yield* play.expect(single).toHaveAttribute("aria-checked", "false")
      yield* play.expect(
        HtmlLocator.role("menuitemcheckbox")
      ).toHaveCount(9)

      yield* play.keydown(single, "Enter")
      yield* play.expect(single).toHaveAttribute("aria-checked", "true")
      yield* play.expect(video).toHaveAttribute("aria-checked", "true")
      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "true")

      yield* play.keydown(video, "Enter")
      yield* play.expect(video).toHaveAttribute("aria-checked", "false")
      yield* play.expect(single).toHaveAttribute("aria-checked", "true")

      yield* play.focus(single)
      yield* play.press("Escape")
      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "false")

      expect(play.root.emitted).toStrictEqual([
        InboxToolbarEvents.ChangedKinds({ kinds: ["video", "single"] }),
        InboxToolbarEvents.ChangedKinds({ kinds: ["single"] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the issue and session chips, clears them and focuses the search field", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialFilter: makeFilter({
          issueKey: "#139",
          sessionId: "session-139"
        })
      })
      const clearIssue = HtmlLocator.role("button", {
        name: labels.clearIssue
      })
      const clearSession = HtmlLocator.role("button", {
        name: labels.clearSession
      })

      yield* play.expect(Locator.text("#139")).toExist()
      yield* play.expect(Locator.text("session-139")).toExist()
      yield* play.expect(Locator.className("review-desk-inbox-toolbar-chip"))
        .toHaveCount(2)
      yield* play.expect(clearIssue).toHaveAttributes({
        type: "button",
        class: "review-desk-button review-desk-inbox-toolbar-chip-clear",
        "data-variant": "ghost",
        "data-size": "icon-xs"
      })
      yield* play.expect(
        Locator.inside(
          clearIssue,
          Locator.attr("data-icon", "inline-end")
        )
      ).toExist()

      yield* play.click(clearIssue)
      yield* play.expect(clearIssue).toHaveCount(0)
      yield* play.expect(Locator.text("#139")).toHaveCount(0)
      yield* play.expect(Locator.text("session-139")).toExist()
      yield* play.expect(search).toBeFocused()

      yield* play.click(clearSession)
      yield* play.expect(clearSession).toHaveCount(0)
      yield* play.expect(Locator.text("session-139")).toHaveCount(0)
      yield* play.expect(
        Locator.className("review-desk-inbox-toolbar-chips")
      ).toHaveCount(0)
      yield* play.expect(search).toBeFocused()

      expect(play.root.emitted).toStrictEqual([
        InboxToolbarEvents.ClearedIssueFilter(),
        InboxToolbarEvents.ClearedSessionFilter()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("focuses the search field when the parent requests it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialFilter: makeFilter(),
        searchFocusRequest: 1
      })
      const agent = scopeButton(labels.status.agent)

      yield* play.focus(agent)
      yield* play.expect(agent).toBeFocused()
      play.root.setProps({
        initialFilter: makeFilter(),
        searchFocusRequest: 2
      })
      yield* play.expect(search).toBeFocused()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("closes the kind menu when returning to the page", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        InboxToolbarRouteHost,
        Router.props(InboxToolbarRoute)
      )

      yield* play.click(kindsTrigger)
      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "true")
      const router = yield* Router.Router
      yield* router.push(InboxToolbarRoute.Other())
      yield* play.expect(Locator.text("Other page")).toExist()
      yield* router.back
      yield* play.expect(kindsTrigger).toExist()
      yield* play.expect(kindsTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )
    }).pipe(Effect.scoped, Effect.provide(routeTestLayer()))
  )
})
