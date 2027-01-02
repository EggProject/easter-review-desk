import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, TestHtmlHost } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Review, Shot } from "@easter-review-desk/review-state/lib/types"
import type { InboxBadgesLabels } from "@easter-review-desk/ui-inbox-badges/inbox-badges"
import {
  InboxList,
  InboxListEvents,
  InboxListGroup
} from "../src/inbox-list.ts"
import type { InboxListLabels } from "../src/inbox-list.ts"
import { InboxFilter } from "@easter-review-desk/ui-inbox-toolbar/inbox-toolbar"
import type {
  InboxToolbarLabels
} from "@easter-review-desk/ui-inbox-toolbar/inbox-toolbar"

const toolbarLabels: InboxToolbarLabels = {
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

const labels: InboxListLabels = {
  inbox: "Inbox",
  empty: "Nothing is waiting for you",
  noMatch: "No reviews match these filters",
  clearFilters: "Clear filters",
  next: "Next item",
  previous: "Previous item",
  open: "Open",
  enter: "Enter",
  toolbar: toolbarLabels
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

const resetFilter = (): InboxFilter => ({
  query: "",
  kinds: [],
  scope: "waiting-user",
  groupBy: "issue",
  order: "oldest"
})

const HarnessProps = Schema.Struct({
  groups: Schema.Array(InboxListGroup),
  initialFilter: InboxFilter,
  selectedId: Schema.optional(Schema.String),
  rowFocusRequest: Schema.optional(Schema.Int)
})

const Harness = Html.component({
  name: "InboxListHarness",
  props: HarnessProps,
  model: Schema.Struct({ filter: InboxFilter }),
  message: InboxListEvents,
  events: InboxListEvents
}).make({
  init: ($) => ({ filter: $.props.initialFilter }),
  update: {
    ChangedQuery: ($, { query }) =>
      $.set({ filter: { ...$.model.filter, query } })
        .emit(InboxListEvents.ChangedQuery({ query })),
    ChangedKinds: ($, { kinds }) =>
      $.set({ filter: { ...$.model.filter, kinds } })
        .emit(InboxListEvents.ChangedKinds({ kinds })),
    ChangedScope: ($, { scope }) =>
      $.set({ filter: { ...$.model.filter, scope } })
        .emit(InboxListEvents.ChangedScope({ scope })),
    ChangedGroupBy: ($, { groupBy }) =>
      $.set({ filter: { ...$.model.filter, groupBy } })
        .emit(InboxListEvents.ChangedGroupBy({ groupBy })),
    ChangedOrder: ($, { order }) =>
      $.set({ filter: { ...$.model.filter, order } })
        .emit(InboxListEvents.ChangedOrder({ order })),
    ClearedIssueFilter: ($) =>
      $.set({ filter: clearIssueFilter($.model.filter) })
        .emit(InboxListEvents.ClearedIssueFilter()),
    ClearedSessionFilter: ($) =>
      $.set({ filter: clearSessionFilter($.model.filter) })
        .emit(InboxListEvents.ClearedSessionFilter()),
    RequestedClearFilters: ($) =>
      $.set({ filter: resetFilter() })
        .emit(InboxListEvents.RequestedClearFilters()),
    FocusedRow: ($, { reviewId }) =>
      $.emit(InboxListEvents.FocusedRow({ reviewId })),
    SelectedRow: ($, { reviewId }) =>
      $.emit(InboxListEvents.SelectedRow({ reviewId })),
    RequestedOpenReview: ($, { reviewId }) =>
      $.emit(InboxListEvents.RequestedOpenReview({ reviewId }))
  },
  view: (h, model) =>
    InboxList(h, {
      props: {
        groups: h.props.groups,
        filter: model.filter,
        labels,
        ...(h.props.selectedId === undefined
          ? {}
          : { selectedId: h.props.selectedId }),
        ...(h.props.rowFocusRequest === undefined
          ? {}
          : { rowFocusRequest: h.props.rowFocusRequest })
      },
      onEmit: {
        ChangedQuery: ({ query }) =>
          InboxListEvents.ChangedQuery({ query }),
        ChangedKinds: ({ kinds }) =>
          InboxListEvents.ChangedKinds({ kinds }),
        ChangedScope: ({ scope }) =>
          InboxListEvents.ChangedScope({ scope }),
        ChangedGroupBy: ({ groupBy }) =>
          InboxListEvents.ChangedGroupBy({ groupBy }),
        ChangedOrder: ({ order }) =>
          InboxListEvents.ChangedOrder({ order }),
        ClearedIssueFilter: () => InboxListEvents.ClearedIssueFilter(),
        ClearedSessionFilter: () => InboxListEvents.ClearedSessionFilter(),
        RequestedClearFilters: () =>
          InboxListEvents.RequestedClearFilters(),
        FocusedRow: ({ reviewId }) =>
          InboxListEvents.FocusedRow({ reviewId }),
        SelectedRow: ({ reviewId }) =>
          InboxListEvents.SelectedRow({ reviewId }),
        RequestedOpenReview: ({ reviewId }) =>
          InboxListEvents.RequestedOpenReview({ reviewId })
      }
    })
})

type SingleReview = Extract<Review, { kind: "single" }>

interface BaseOverrides {
  readonly title?: string
  readonly question?: string
  readonly issueKey?: string
  readonly sessionId?: string
  readonly status?: Review["status"]
  readonly createdAt?: string
  readonly options?: SingleReview["options"]
  readonly rounds?: SingleReview["rounds"]
  readonly comments?: SingleReview["comments"]
}

const baseFields = (id: string, overrides: BaseOverrides = {}) => ({
  id,
  title: overrides.title ?? `Review ${id}`,
  question: overrides.question ?? "Is the result right?",
  issueKey: overrides.issueKey ?? "#139",
  sessionId: overrides.sessionId ?? "session-139",
  page: "review",
  tags: [],
  status: overrides.status ?? "waiting-user",
  createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
  rounds: overrides.rounds ?? [],
  options: overrides.options ?? [],
  markers: [],
  comments: overrides.comments ?? []
})

const makeShot = (id: string, width = 800): Shot => ({
  id,
  src: `/media/${id}.png`,
  width,
  measuredWidth: width,
  height: 600,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
})

const makeSingle = (
  id: string,
  overrides: BaseOverrides & { readonly shots?: ReadonlyArray<Shot> } = {}
): Review => ({
  ...baseFields(id, overrides),
  kind: "single",
  sides: [
    {
      id: "a",
      label: "Result",
      shots: overrides.shots === undefined ? [] : [...overrides.shots]
    }
  ]
})

const makeText = (id: string, overrides: BaseOverrides = {}): Review => ({
  ...baseFields(id, overrides),
  kind: "text",
  before: { label: "Before", text: "Old text" },
  after: { label: "After", text: "New text" }
})

const makeVideo = (id: string, overrides: BaseOverrides = {}): Review => ({
  ...baseFields(id, overrides),
  kind: "video",
  src: "/media/demo.mp4"
})

const makeHtml = (id: string, overrides: BaseOverrides = {}): Review => ({
  ...baseFields(id, overrides),
  kind: "html",
  panes: [
    {
      id: "a",
      label: "Page",
      bundle: {
        id: "bundle-a",
        flavor: "mockup",
        entry: "index.html",
        files: { "index.html": "<p>Hello</p>" },
        widths: [800]
      }
    }
  ]
})

const makeVariants = (id: string, overrides: BaseOverrides = {}): Review => ({
  ...baseFields(id, overrides),
  kind: "variants",
  options: [
    {
      id: "option-a",
      label: "Bundle option",
      description: "HTML bundle variant",
      recommended: false,
      bundle: {
        id: "bundle-b",
        flavor: "prototype",
        entry: "index.html",
        files: { "index.html": "<p>Hi</p>" },
        widths: [800]
      }
    }
  ]
})

const badgesFor = (review: Review): InboxBadgesLabels => ({
  kind: `Kind ${review.kind}`,
  filterIssue: `Filter by issue ${review.issueKey}`,
  filterSession: `Filter by session ${review.sessionId}`,
  waiting: `Waiting since ${review.createdAt}`,
  status: `Status ${review.status}`,
  mismatch: "Width mismatch"
})

const row = (review: Review): InboxListGroup["reviews"][number] => ({
  review,
  badges: badgesFor(review)
})

const rowLocator = (reviewId: string) =>
  Locator.attr("id", `inbox-row-${reviewId}`)

const search = HtmlLocator.role("searchbox", { name: toolbarLabels.search })
const scopeGroup = HtmlLocator.role("group", { name: toolbarLabels.waitingFor })
const groupByGroup = HtmlLocator.role("group", { name: toolbarLabels.group })
const sortGroup = HtmlLocator.role("group", { name: toolbarLabels.sort })
const kindsTrigger = Locator.and(
  HtmlLocator.role("button", { name: toolbarLabels.kind }),
  Locator.attr("aria-haspopup", "menu")
)
const scopeButton = (name: string) =>
  Locator.inside(scopeGroup, HtmlLocator.role("button", { name }))
const groupByButton = (name: string) =>
  Locator.inside(groupByGroup, HtmlLocator.role("button", { name }))
const sortButton = (name: string) =>
  Locator.inside(sortGroup, HtmlLocator.role("button", { name }))

const iconClass = (reviewId: string) => {
  const expected: Record<string, string> = {
    r2: "lucide lucide-image",
    r3: "lucide lucide-file-text",
    r4: "lucide lucide-video",
    r5: "lucide lucide-app-window",
    r6: "lucide lucide-app-window"
  }
  return expected[reviewId] ?? ""
}

describe("InboxList", () => {
  it.effect("renders the grouped rows, media, icons, badges, footer and selected state", () =>
    Effect.gen(function*() {
      const r1 = makeSingle("r1", {
        title: "First review",
        question: "Is the first result right?",
        shots: [makeShot("r1-shot")]
      })
      const r2 = makeSingle("r2", {
        title: "Second review",
        question: "Is the second result right?"
      })
      const r3 = makeText("r3", {
        title: "Text review",
        question: "Is the text right?"
      })
      const r4 = makeVideo("r4", {
        title: "Video review",
        question: "Is the video right?",
        status: "waiting-agent"
      })
      const r5 = makeHtml("r5", {
        title: "HTML review",
        question: "Is the page right?"
      })
      const r6 = makeVariants("r6", {
        title: "Variants review",
        question: "Is the variant right?"
      })
      const groups: Array<InboxListGroup> = [
        {
          key: "#139",
          label: "#139 Login",
          count: "2",
          reviews: [row(r1), row(r2)]
        },
        {
          key: "all",
          label: "",
          count: "",
          reviews: [row(r3), row(r4)]
        },
        {
          key: "apps",
          label: "Apps",
          count: "2",
          reviews: [row(r5), row(r6)]
        }
      ]
      const play = yield* HtmlPlay.make(Harness, {
        groups,
        initialFilter: makeFilter(),
        selectedId: "r2"
      })

      yield* play.expect(Locator.className("review-desk-inbox-list"))
        .toHaveAttribute("aria-label", labels.inbox)
      yield* play.expect(search).toExist()
      yield* play.expect(Locator.attr("data-slot", "scroll-area")).toExist()
      yield* play.expect(Locator.attr("data-slot", "scroll-area-content"))
        .toExist()

      yield* play.expect(Locator.text("#139 Login (2)")).toExist()
      yield* play.expect(Locator.text("Apps (2)")).toExist()
      yield* play.expect(
        Locator.className("review-desk-inbox-list-heading")
      ).toHaveCount(2)
      yield* play.expect(
        Locator.className("review-desk-inbox-list-group")
      ).toHaveCount(3)
      yield* play.expect(
        Locator.inside(
          Locator.className("review-desk-inbox-list-group"),
          HtmlLocator.role("group")
        )
      ).toHaveCount(3)

      for (const review of [r1, r2, r3, r4, r5, r6]) {
        yield* play.expect(rowLocator(review.id)).toHaveAttributes({
          role: "button",
          "data-slot": "item",
          "data-size": "sm",
          tabindex: "0"
        })
      }
      yield* play.expect(rowLocator("r2")).toHaveAttributes({
        "data-variant": "muted",
        "aria-current": "true"
      })
      yield* play.expect(rowLocator("r1")).toHaveAttributes({
        "data-variant": "default",
        "aria-current": false
      })

      const image = Locator.inside(rowLocator("r1"), Locator.tag("img"))
      yield* play.expect(image).toHaveCount(1)
      yield* play.expect(image).toHaveAttributes({
        src: "/media/r1-shot.png",
        alt: "",
        class: "review-desk-inbox-list-thumb"
      })
      yield* play.expect(Locator.tag("img")).toHaveCount(1)

      for (const reviewId of ["r2", "r3", "r4", "r5", "r6"]) {
        const icon = Locator.inside(
          rowLocator(reviewId),
          Locator.attr("data-slot", "item-media")
        )
        yield* play.expect(
          Locator.inside(icon, Locator.tag("svg"))
        ).toHaveAttributes({
          xmlns: "http://www.w3.org/2000/svg",
          width: "24",
          height: "24",
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true",
          class: iconClass(reviewId)
        })
      }

      const firstRow = rowLocator("r1")
      yield* play.expect(
        Locator.inside(firstRow, Locator.text("First review"))
      ).toExist()
      yield* play.expect(
        Locator.inside(firstRow, Locator.text("Is the first result right?"))
      ).toExist()
      yield* play.expect(
        Locator.inside(
          firstRow,
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text("Kind single")
          )
        )
      ).toHaveAttribute("data-variant", "secondary")
      yield* play.expect(
        Locator.inside(
          firstRow,
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text("#139")
          )
        )
      ).toHaveAttribute("data-variant", "outline")
      yield* play.expect(
        Locator.inside(
          firstRow,
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text("session-139")
          )
        )
      ).toHaveAttribute("data-variant", "outline")
      yield* play.expect(
        Locator.inside(
          firstRow,
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text("Waiting since 2026-01-01T00:00:00.000Z")
          )
        )
      ).toHaveAttribute("data-variant", "outline")
      yield* play.expect(
        Locator.inside(firstRow, Locator.attr("data-slot", "badge"))
      ).toHaveCount(4)
      yield* play.expect(
        Locator.inside(rowLocator("r4"), Locator.attr("data-slot", "badge"))
      ).toHaveCount(5)
      yield* play.expect(
        Locator.inside(
          rowLocator("r4"),
          Locator.text("Status waiting-agent")
        )
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: badgesFor(r1).filterIssue })
      ).toHaveCount(0)

      const footer = Locator.className("review-desk-inbox-list-footer")
      yield* play.expect(footer).toExist()
      yield* play.expect(
        Locator.inside(footer, Locator.attr("data-slot", "kbd"))
      ).toHaveCount(5)
      yield* play.expect(Locator.inside(footer, Locator.text("J"))).toExist()
      yield* play.expect(Locator.inside(footer, Locator.text("↓"))).toExist()
      yield* play.expect(Locator.inside(footer, Locator.text("K"))).toExist()
      yield* play.expect(Locator.inside(footer, Locator.text("↑"))).toExist()
      yield* play.expect(
        Locator.inside(footer, Locator.text(labels.next))
      ).toExist()
      yield* play.expect(
        Locator.inside(footer, Locator.text(labels.previous))
      ).toExist()
      yield* play.expect(
        Locator.inside(footer, Locator.text(labels.open))
      ).toExist()
      yield* play.expect(
        Locator.inside(
          footer,
          Locator.and(
            Locator.attr("aria-hidden", "true"),
            Locator.text("⏎")
          )
        )
      ).toExist()
      yield* play.expect(
        Locator.inside(
          footer,
          Locator.and(
            Locator.className("review-desk-inbox-list-sr-only"),
            Locator.text(labels.enter)
          )
        )
      ).toExist()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports row focus, selection, double click and keyboard opening", () =>
    Effect.gen(function*() {
      const r1 = makeSingle("r1", { title: "First review" })
      const r2 = makeSingle("r2", { title: "Second review" })
      const groups: Array<InboxListGroup> = [
        {
          key: "#139",
          label: "#139 Login",
          count: "2",
          reviews: [row(r1), row(r2)]
        }
      ]
      const play = yield* HtmlPlay.make(Harness, {
        groups,
        initialFilter: makeFilter(),
        selectedId: "r1"
      })

      yield* play.click(rowLocator("r1"))
      yield* play.fire(rowLocator("r1"), "dblclick", {})
      yield* play.focus(rowLocator("r2"))
      yield* play.keydown(rowLocator("r2"), "Enter")
      yield* play.keydown(rowLocator("r2"), " ")
      yield* play.keydown(rowLocator("r2"), "x")
      yield* play.expectIgnored()

      expect(play.root.emitted).toStrictEqual([
        InboxListEvents.FocusedRow({ reviewId: "r1" }),
        InboxListEvents.SelectedRow({ reviewId: "r1" }),
        InboxListEvents.RequestedOpenReview({ reviewId: "r1" }),
        InboxListEvents.FocusedRow({ reviewId: "r2" }),
        InboxListEvents.RequestedOpenReview({ reviewId: "r2" }),
        InboxListEvents.RequestedOpenReview({ reviewId: "r2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("focuses and scrolls the selected row when the parent requests it", () => {
    const scrolls: Array<Html.ScrollOptions> = []
    const layer = Layer.merge(
      TestHost.layer(),
      TestHtmlHost.layer({
        scrollIntoView: (...args) => {
          scrolls.push(args[1])
        }
      })
    )
    const r1 = makeSingle("r1", { title: "First review" })
    const r2 = makeSingle("r2", { title: "Second review" })
    const groups: Array<InboxListGroup> = [
      {
        key: "#139",
        label: "#139 Login",
        count: "2",
        reviews: [row(r1), row(r2)]
      }
    ]
    const props = {
      groups,
      initialFilter: makeFilter(),
      selectedId: "r1",
      rowFocusRequest: 0
    }
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, props)
      yield* play.expect(rowLocator("r1")).toBeFocused(false)

      play.root.setProps({
        ...props,
        selectedId: "r2",
        rowFocusRequest: 1
      })

      yield* play.expect(rowLocator("r2")).toBeFocused()
      yield* play.expect(rowLocator("r2")).toHaveAttributes({
        "data-variant": "muted",
        "aria-current": "true"
      })
      yield* play.expect(rowLocator("r1")).toHaveAttributes({
        "data-variant": "default",
        "aria-current": false
      })
      expect(scrolls).toHaveLength(1)
      expect(scrolls[0]?.block).toBe("nearest")
      expect(play.root.emitted).toStrictEqual([
        InboxListEvents.FocusedRow({ reviewId: "r2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(layer))
  })

  it.effect("does not replay a stale row focus or scroll after going back", () => {
    const scrolls: Array<Html.ScrollOptions> = []
    const HistoryRoute = Route.union({
      Inbox: Route.make("/inbox"),
      Other: Route.make("/other"),
      NotFound: Route.make("/*")
    })
    const layer = Layer.mergeAll(
      Router.memory({
        routes: HistoryRoute,
        url: HistoryRoute.Inbox.href()
      }),
      TestHtmlHost.layer({
        scrollIntoView: (...args) => {
          scrolls.push(args[1])
        }
      })
    ).pipe(Layer.provideMerge(TestHost.layer()))
    const r1 = makeSingle("r1", { title: "First review" })
    const r2 = makeSingle("r2", { title: "Second review" })
    const groups: Array<InboxListGroup> = [
      {
        key: "#139",
        label: "#139 Login",
        count: "2",
        reviews: [row(r1), row(r2)]
      }
    ]
    const ListPageMessage = UiSchema.TaggedEnum({ Advanced: {} })
    const ListPage = Html.component({
      name: "InboxListHistoryPage",
      model: Schema.Struct({ rowFocusRequest: Schema.Int }),
      message: ListPageMessage,
      restore: false
    }).make({
      init: () => ({ rowFocusRequest: 0 }),
      update: {
        Advanced: ($) =>
          $.evolve({ rowFocusRequest: $.model.rowFocusRequest + 1 })
      },
      view: (h, model) =>
        h.div(
          h.button.on("click", ListPageMessage.Advanced()).children("Next"),
          Harness(h, {
            props: {
              groups,
              initialFilter: makeFilter(),
              selectedId: "r2",
              rowFocusRequest: model.rowFocusRequest
            }
          })
        )
    })
    const AppMessage = UiSchema.TaggedEnum({
      ChangedRoute: { route: HistoryRoute }
    })
    const App = Html.component({
      name: "InboxListHistoryApp",
      props: Schema.Struct({ route: HistoryRoute }),
      model: Schema.Struct({ route: HistoryRoute }),
      message: AppMessage
    }).make({
      init: ($) => ({ route: $.props.route }),
      update: {
        ChangedRoute: ($, { route }) => $.evolve({ route })
      },
      subscriptions: ({ model }) => [
        Router.subscription(
          HistoryRoute,
          model.route,
          (route) => AppMessage.ChangedRoute({ route })
        )
      ],
      view: (h, model) =>
        HistoryRoute.match(model.route, {
          Inbox: () =>
            ListPage(h, { key: HistoryRoute.printPath(model.route) }),
          Other: () => h.p("Other page"),
          NotFound: () => h.p("Not found")
        })
    })
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(App, Router.props(HistoryRoute))
      const router = yield* Router.Router

      yield* play.expect(rowLocator("r2")).toBeFocused(false)
      yield* play.click(HtmlLocator.role("button", { name: "Next" }))
      yield* play.expect(rowLocator("r2")).toBeFocused()
      expect(scrolls).toHaveLength(1)

      yield* router.navigate(HistoryRoute.Other.href())
      yield* play.expect(Locator.text("Other page")).toExist()

      yield* router.back
      yield* play.expect(HtmlLocator.role("button", { name: "Next" }))
        .toExist()
      yield* play.expect(rowLocator("r2")).toBeFocused(false)
      expect(scrolls).toHaveLength(1)
    }).pipe(Effect.scoped, Effect.provide(layer))
  })

  it.effect("shows the starting empty state without a clear action", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        groups: [],
        initialFilter: makeFilter()
      })

      yield* play.expect(Locator.text(labels.empty)).toExist()
      yield* play.expect(Locator.text(labels.noMatch)).toHaveCount(0)
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.clearFilters })
      ).toHaveCount(0)
      yield* play.expect(search).toExist()
      yield* play.expect(
        Locator.className("review-desk-inbox-list-footer")
      ).toExist()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the filtered empty state, clears the filter and focuses the search field", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        groups: [],
        initialFilter: makeFilter({ scope: "all", query: "missing" })
      })
      const clear = HtmlLocator.role("button", {
        name: labels.clearFilters
      })

      yield* play.expect(Locator.text(labels.noMatch)).toExist()
      yield* play.expect(Locator.text(labels.empty)).toHaveCount(0)
      yield* play.expect(clear).toExist()

      yield* play.click(clear)
      yield* play.expect(Locator.text(labels.empty)).toExist()
      yield* play.expect(Locator.text(labels.noMatch)).toHaveCount(0)
      yield* play.expect(clear).toHaveCount(0)
      yield* play.expect(search).toBeFocused()
      expect(play.root.emitted).toStrictEqual([
        InboxListEvents.RequestedClearFilters()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("forwards every toolbar event and updates the controlled filter", () =>
    Effect.gen(function*() {
      const r1 = makeSingle("r1")
      const groups: Array<InboxListGroup> = [
        {
          key: "#139",
          label: "#139 Login",
          count: "1",
          reviews: [row(r1)]
        }
      ]
      const play = yield* HtmlPlay.make(Harness, {
        groups,
        initialFilter: makeFilter({
          issueKey: "#139",
          sessionId: "session-139"
        })
      })
      const clearIssue = HtmlLocator.role("button", {
        name: toolbarLabels.clearIssue
      })
      const clearSession = HtmlLocator.role("button", {
        name: toolbarLabels.clearSession
      })
      const chips = Locator.className("review-desk-inbox-toolbar-chips")
      const htmlItem = HtmlLocator.role("menuitemcheckbox", {
        name: toolbarLabels.kinds.html
      })

      yield* play.expect(clearIssue).toExist()
      yield* play.expect(clearSession).toExist()
      yield* play.expect(
        Locator.inside(chips, Locator.text("#139"))
      ).toExist()
      yield* play.expect(
        Locator.inside(chips, Locator.text("session-139"))
      ).toExist()

      yield* play.type(search, "layout")
      yield* play.expect(search).toHaveValue("layout")

      yield* play.click(scopeButton(toolbarLabels.status.agent))
      yield* play.expect(scopeButton(toolbarLabels.status.agent))
        .toHaveAttribute("aria-pressed", "true")

      yield* play.click(groupByButton(toolbarLabels.session))
      yield* play.expect(groupByButton(toolbarLabels.session))
        .toHaveAttribute("aria-pressed", "true")

      yield* play.click(sortButton(toolbarLabels.newest))
      yield* play.expect(sortButton(toolbarLabels.newest))
        .toHaveAttribute("aria-pressed", "true")

      yield* play.click(kindsTrigger)
      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "true")
      yield* play.click(htmlItem)
      yield* play.expect(htmlItem).toHaveAttribute("aria-checked", "true")
      yield* play.focus(htmlItem)
      yield* play.press("Escape")
      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "false")

      yield* play.click(clearIssue)
      yield* play.expect(clearIssue).toHaveCount(0)
      yield* play.expect(
        Locator.inside(chips, Locator.text("#139"))
      ).toHaveCount(0)
      yield* play.expect(
        Locator.inside(chips, Locator.text("session-139"))
      ).toExist()
      yield* play.expect(search).toBeFocused()

      yield* play.click(clearSession)
      yield* play.expect(clearSession).toHaveCount(0)
      yield* play.expect(chips).toHaveCount(0)
      yield* play.expect(search).toBeFocused()

      expect(play.root.emitted).toStrictEqual([
        InboxListEvents.ChangedQuery({ query: "layout" }),
        InboxListEvents.ChangedScope({ scope: "waiting-agent" }),
        InboxListEvents.ChangedGroupBy({ groupBy: "session" }),
        InboxListEvents.ChangedOrder({ order: "newest" }),
        InboxListEvents.ChangedKinds({ kinds: ["html"] }),
        InboxListEvents.ClearedIssueFilter(),
        InboxListEvents.ClearedSessionFilter()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
