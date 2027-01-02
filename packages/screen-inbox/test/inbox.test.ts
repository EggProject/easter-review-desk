import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestGlobalEvents,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Review } from "@easter-review-desk/domain-schemas/review"
import type { Shot } from "@easter-review-desk/review-state/lib/types"
import type { InboxBadgesLabels } from "@easter-review-desk/ui-inbox-badges/inbox-badges"
import { InboxFilter } from "@easter-review-desk/ui-inbox-toolbar/inbox-toolbar"
import type {
  InboxToolbarLabels
} from "@easter-review-desk/ui-inbox-toolbar/inbox-toolbar"
import {
  InboxIssue,
  createInboxScreen,
  InboxScreenEvents,
  initialInboxFilter
} from "../src/inbox.ts"
import type { InboxScreenLabels } from "../src/inbox.ts"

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

const screenLabels: InboxScreenLabels = {
  list: {
    inbox: "Inbox",
    empty: "Nothing is waiting for you",
    noMatch: "No reviews match these filters",
    clearFilters: "Clear filters",
    next: "Next item",
    previous: "Previous item",
    open: "Open",
    enter: "Enter",
    toolbar: toolbarLabels
  },
  preview: {
    preview: "Preview",
    options: "Options",
    recommended: "Recommended",
    latestNote: "Latest note"
  },
  resize: "Resize panels"
}

const layout = { firstPct: 42, minPct: 28 }

const badgesFor = (review: Review): InboxBadgesLabels => ({
  kind: `Kind ${review.kind}`,
  filterIssue: `Filter by issue ${review.issueKey}`,
  filterSession: `Filter by session ${review.sessionId}`,
  waiting: `Waiting since ${review.createdAt}`,
  status: `Status ${review.status}`,
  mismatch: "Width mismatch"
})

const HarnessProps = Schema.Struct({
  reviews: Schema.Array(Review),
  issues: Schema.Array(InboxIssue),
  initialFilter: InboxFilter,
  wide: Schema.Boolean
})

const InboxScreen = createInboxScreen(() => "other")

const Harness = Html.component({
  name: "InboxScreenHarness",
  props: HarnessProps,
  model: Schema.Struct({ filter: InboxFilter }),
  message: InboxScreenEvents,
  events: InboxScreenEvents
}).make({
  init: ($) => ({ filter: $.props.initialFilter }),
  update: {
    ChangedFilter: ($, { filter }) =>
      $.set({ filter }).emit(InboxScreenEvents.ChangedFilter({ filter })),
    SelectedReview: ($, { reviewId }) =>
      $.emit(InboxScreenEvents.SelectedReview({ reviewId })),
    RequestedOpenReview: ($, { reviewId }) =>
      $.emit(InboxScreenEvents.RequestedOpenReview({ reviewId }))
  },
  view: (h, model) =>
    InboxScreen(h, {
      reviews: h.props.reviews,
      issues: h.props.issues,
      filter: model.filter,
      wide: h.props.wide,
      layout,
      labels: screenLabels,
      formatCount: (total) => String(total),
      formatScreenshot: (width) =>
        `Screenshot at ${String(width)} pixels`,
      reviewBadges: badgesFor,
      formatWaiting: (at) => `waiting at ${at}`,
      onEmit: {
        ChangedFilter: ({ filter }) =>
          InboxScreenEvents.ChangedFilter({ filter }),
        SelectedReview: ({ reviewId }) =>
          InboxScreenEvents.SelectedReview({ reviewId }),
        RequestedOpenReview: ({ reviewId }) =>
          InboxScreenEvents.RequestedOpenReview({ reviewId })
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

const issues = [
  { key: "#139", title: "Login" },
  { key: "#140", title: "Settings" }
]

const r1 = makeSingle("r1", {
  title: "First review",
  question: "Is the first result right?",
  createdAt: "2026-01-01T00:00:00.000Z",
  shots: [makeShot("r1-shot", 800)],
  options: [
    {
      id: "option-1",
      label: "Accept",
      description: "Looks good",
      recommended: true
    },
    {
      id: "option-2",
      label: "Reject",
      description: "Needs work",
      recommended: false
    }
  ],
  comments: [
    {
      id: "comment-1",
      author: "agent",
      text: "Older note",
      at: "2026-01-01T00:00:00.000Z"
    },
    {
      id: "comment-2",
      author: "user",
      text: "Newest note",
      at: "2026-01-02T00:00:00.000Z"
    }
  ]
})

const r2 = makeText("r2", {
  title: "Second text",
  question: "Is the second text right?",
  createdAt: "2026-01-02T00:00:00.000Z",
  sessionId: "session-140",
  comments: []
})

const r3 = makeVideo("r3", {
  title: "Third agent",
  question: "Is the video right?",
  createdAt: "2026-01-03T00:00:00.000Z",
  status: "waiting-agent",
  issueKey: "#140",
  sessionId: "session-140"
})

const r4 = makeSingle("r4", {
  title: "Closed review",
  question: "Is the closed result right?",
  createdAt: "2026-01-04T00:00:00.000Z",
  status: "decided",
  issueKey: "#140",
  sessionId: "session-141"
})

const rowLocator = (reviewId: string) =>
  Locator.attr("id", `inbox-row-${reviewId}`)
const splitLocator = Locator.className("review-desk-screen-inbox")
const listLocator = Locator.className("review-desk-inbox-list")
const previewLocator = Locator.className("review-desk-inbox-preview")
const separatorLocator = HtmlLocator.role("separator", {
  name: screenLabels.resize
})
const search = HtmlLocator.role("searchbox", {
  name: toolbarLabels.search
})
const scopeGroup = HtmlLocator.role("group", {
  name: toolbarLabels.waitingFor
})
const groupByGroup = HtmlLocator.role("group", {
  name: toolbarLabels.group
})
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
const clearButton = HtmlLocator.role("button", {
  name: screenLabels.list.clearFilters
})
const clearIssueButton = HtmlLocator.role("button", {
  name: toolbarLabels.clearIssue
})
const clearSessionButton = HtmlLocator.role("button", {
  name: toolbarLabels.clearSession
})
const badges = badgesFor(r1)
const previewTitle = (title: string) =>
  Locator.inside(previewLocator, Locator.text(title))

interface DocumentKeyDetails {
  readonly ctrl?: boolean
  readonly meta?: boolean
  readonly alt?: boolean
  readonly repeat?: boolean
  readonly editable?: boolean
  readonly modal?: boolean
  readonly defaultPrevented?: boolean
}

const fireDocumentKey = (
  key: string,
  details: DocumentKeyDetails = {}
) =>
  Effect.gen(function*() {
    const prevented = yield* TestGlobalEvents.fire("document", "keydown", {
      key,
      ctrl: details.ctrl ?? false,
      meta: details.meta ?? false,
      alt: details.alt ?? false,
      repeat: details.repeat ?? false,
      editable: details.editable ?? false,
      modal: details.modal ?? false,
      defaultPrevented: details.defaultPrevented ?? false
    })
    yield* TestHost.settle
    return prevented
  })

describe("InboxScreen", () => {
  it.effect("renders the wide split, list rows, preview and its open and filter events", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        reviews: [r1, r2, r3, r4],
        issues,
        initialFilter: initialInboxFilter,
        wide: true
      })

      yield* play.expect(splitLocator).toExist()
      yield* play.expect(Locator.attr("data-slot", "resizable-panel-group"))
        .toHaveCount(1)
      yield* play.expect(Locator.attr("data-slot", "resizable-panel"))
        .toHaveCount(2)
      yield* play.expect(
        Locator.inside(
          Locator.attr("data-slot", "resizable-panel-group"),
          Locator.attr("data-index", "0")
        )
      ).toHaveAttribute("data-size", "42")
      yield* play.expect(
        Locator.inside(
          Locator.attr("data-slot", "resizable-panel-group"),
          Locator.attr("data-index", "1")
        )
      ).toHaveAttribute("data-size", "58")
      yield* play.expect(separatorLocator).toHaveAttributes({
        role: "separator",
        "aria-label": screenLabels.resize,
        "aria-orientation": "vertical",
        "aria-valuenow": "42",
        "aria-valuemin": "28",
        "aria-valuemax": "72",
        tabindex: "0"
      })
      yield* play.expect(
        Locator.inside(
          separatorLocator,
          Locator.className("review-desk-resizable-handle-bar")
        )
      ).toExist()

      yield* play.focus(separatorLocator)
      yield* play.keydown(separatorLocator, "ArrowLeft")
      yield* play.expect(separatorLocator).toHaveAttribute(
        "aria-valuenow",
        "37"
      )
      yield* play.expect(
        Locator.inside(
          Locator.attr("data-slot", "resizable-panel-group"),
          Locator.attr("data-index", "0")
        )
      ).toHaveAttribute("data-size", "37")
      yield* play.expect(
        Locator.inside(
          Locator.attr("data-slot", "resizable-panel-group"),
          Locator.attr("data-index", "1")
        )
      ).toHaveAttribute("data-size", "63")

      yield* play.expect(listLocator).toHaveAttribute(
        "aria-label",
        screenLabels.list.inbox
      )
      yield* play.expect(search).toExist()
      yield* play.expect(Locator.text("#139 Login (2)")).toExist()
      yield* play.expect(Locator.text("#140 Settings (2)")).toHaveCount(0)
      yield* play.expect(rowLocator("r1")).toExist()
      yield* play.expect(rowLocator("r2")).toExist()
      yield* play.expect(rowLocator("r3")).toHaveCount(0)
      yield* play.expect(rowLocator("r4")).toHaveCount(0)
      yield* play.expect(rowLocator("r1")).toHaveAttributes({
        "data-variant": "muted",
        "aria-current": "true"
      })
      yield* play.expect(rowLocator("r2")).toHaveAttributes({
        "data-variant": "default",
        "aria-current": false
      })
      yield* play.expect(
        Locator.inside(rowLocator("r1"), Locator.tag("img"))
      ).toHaveAttributes({
        src: "/media/r1-shot.png",
        alt: "",
        class: "review-desk-inbox-list-thumb"
      })
      yield* play.expect(
        Locator.inside(
          rowLocator("r2"),
          Locator.and(
            Locator.tag("svg"),
            Locator.className("lucide-file-text")
          )
        )
      ).toExist()
      yield* play.expect(
        Locator.className("review-desk-inbox-list-footer")
      ).toExist()

      yield* play.expect(previewLocator).toHaveAttribute(
        "aria-label",
        screenLabels.preview.preview
      )
      yield* play.expect(previewTitle("First review")).toExist()
      yield* play.expect(previewTitle(r1.question)).toExist()
      const issueBadge = Locator.inside(
        previewLocator,
        HtmlLocator.role("button", { name: badges.filterIssue })
      )
      const sessionBadge = Locator.inside(
        previewLocator,
        HtmlLocator.role("button", { name: badges.filterSession })
      )
      yield* play.expect(issueBadge).toHaveText("#139")
      yield* play.expect(sessionBadge).toHaveText("session-139")

      const screenshot = Locator.inside(previewLocator, Locator.tag("img"))
      yield* play.expect(screenshot).toHaveCount(1)
      yield* play.expect(screenshot).toHaveAttributes({
        src: "/media/r1-shot.png",
        alt: "Screenshot at 800 pixels",
        class: "review-desk-inbox-preview-screenshot"
      })

      const options = Locator.inside(
        previewLocator,
        HtmlLocator.role("group", {
          name: screenLabels.preview.options
        })
      )
      yield* play.expect(options).toExist()
      yield* play.expect(
        Locator.inside(previewLocator, Locator.text("Accept"))
      ).toExist()
      yield* play.expect(
        Locator.inside(previewLocator, Locator.text("Reject"))
      ).toExist()
      yield* play.expect(
        Locator.inside(
          previewLocator,
          Locator.text(screenLabels.preview.recommended)
        )
      ).toHaveCount(1)

      yield* play.expect(
        Locator.inside(
          previewLocator,
          Locator.text(screenLabels.preview.latestNote)
        )
      ).toExist()
      yield* play.expect(previewTitle("Newest note")).toExist()
      yield* play.expect(previewTitle("Older note")).toHaveCount(0)
      yield* play.expect(
        previewTitle("waiting at 2026-01-02T00:00:00.000Z")
      ).toExist()

      const openButton = Locator.inside(
        previewLocator,
        Locator.className("review-desk-inbox-preview-open")
      )
      yield* play.expect(openButton).toExist()
      yield* play.click(openButton)
      expect(play.root.emitted).toStrictEqual([
        InboxScreenEvents.RequestedOpenReview({ reviewId: "r1" })
      ])

      yield* play.click(issueBadge)
      yield* play.expect(
        Locator.className("review-desk-inbox-toolbar-chips")
      ).toExist()
      yield* play.expect(clearIssueButton).toExist()
      yield* play.click(sessionBadge)
      yield* play.expect(clearSessionButton).toExist()
      expect(play.root.emitted).toStrictEqual([
        InboxScreenEvents.RequestedOpenReview({ reviewId: "r1" }),
        InboxScreenEvents.ChangedFilter({
          filter: { ...initialInboxFilter, issueKey: "#139" }
        }),
        InboxScreenEvents.ChangedFilter({
          filter: {
            ...initialInboxFilter,
            issueKey: "#139",
            sessionId: "session-139"
          }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("selects a clicked row on the wide layout and opens rows directly on the narrow layout", () =>
    Effect.gen(function*() {
      const widePlay = yield* HtmlPlay.make(Harness, {
        reviews: [r1, r2],
        issues,
        initialFilter: initialInboxFilter,
        wide: true
      })

      yield* widePlay.click(rowLocator("r2"))
      yield* widePlay.expect(rowLocator("r2")).toHaveAttributes({
        "data-variant": "muted",
        "aria-current": "true"
      })
      yield* widePlay.expect(rowLocator("r1")).toHaveAttributes({
        "data-variant": "default",
        "aria-current": false
      })
      yield* widePlay.expect(previewTitle("Second text")).toExist()
      yield* widePlay.expect(
        Locator.inside(previewLocator, Locator.tag("img"))
      ).toHaveCount(0)
      yield* widePlay.expect(
        Locator.inside(
          previewLocator,
          Locator.className("review-desk-inbox-preview-latest")
        )
      ).toHaveCount(0)
      yield* widePlay.expect(
        Locator.inside(
          previewLocator,
          HtmlLocator.role("group", {
            name: screenLabels.preview.options
          })
        )
      ).toHaveCount(0)

      yield* widePlay.fire(rowLocator("r1"), "dblclick", {})
      yield* widePlay.expect(previewTitle("Second text")).toExist()
      expect(widePlay.root.emitted).toStrictEqual([
        InboxScreenEvents.SelectedReview({ reviewId: "r2" }),
        InboxScreenEvents.RequestedOpenReview({ reviewId: "r1" })
      ])

      const narrowPlay = yield* HtmlPlay.make(Harness, {
        reviews: [r1, r2],
        issues,
        initialFilter: initialInboxFilter,
        wide: false
      })

      yield* narrowPlay.expect(splitLocator).toHaveCount(0)
      yield* narrowPlay.expect(
        Locator.attr("data-slot", "resizable-panel-group")
      ).toHaveCount(0)
      yield* narrowPlay.expect(previewLocator).toHaveCount(0)
      yield* narrowPlay.expect(listLocator).toExist()

      yield* narrowPlay.click(rowLocator("r2"))
      expect(narrowPlay.root.emitted).toStrictEqual([
        InboxScreenEvents.SelectedReview({ reviewId: "r2" }),
        InboxScreenEvents.RequestedOpenReview({ reviewId: "r2" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("moves the selection with the document keys, focuses and scrolls the row, and guards the keys", () => {
    const scrolls: Array<Html.ScrollOptions> = []
    const layer = Layer.merge(
      TestHost.layer(),
      Layer.merge(
        TestHtmlHost.layer({
          scrollIntoView: (...args) => {
            scrolls.push(args[1])
          }
        }),
        TestGlobalEvents.layer
      )
    )
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        reviews: [r1, r2],
        issues,
        initialFilter: initialInboxFilter,
        wide: true
      })

      expect(yield* fireDocumentKey("j")).toBe(true)
      yield* play.expect(rowLocator("r2")).toBeFocused()
      yield* play.expect(rowLocator("r2")).toHaveAttributes({
        "data-variant": "muted",
        "aria-current": "true"
      })
      yield* play.expect(previewTitle("Second text")).toExist()
      expect(scrolls).toHaveLength(1)
      expect(scrolls[0]?.block).toBe("nearest")
      expect(play.root.emitted).toStrictEqual([
        InboxScreenEvents.SelectedReview({ reviewId: "r2" })
      ])

      // The original screen consumes navigation at each end without moving.
      expect(yield* fireDocumentKey("j")).toBe(true)
      yield* play.expect(rowLocator("r2")).toBeFocused()
      expect(scrolls).toHaveLength(1)
      expect(play.root.emitted).toHaveLength(1)

      expect(yield* fireDocumentKey("k")).toBe(true)
      yield* play.expect(rowLocator("r1")).toBeFocused()
      yield* play.expect(previewTitle("First review")).toExist()
      expect(scrolls).toHaveLength(2)

      expect(yield* fireDocumentKey("k")).toBe(true)
      yield* play.expect(rowLocator("r1")).toBeFocused()
      expect(play.root.emitted).toHaveLength(2)
      expect(scrolls).toHaveLength(2)

      expect(yield* fireDocumentKey("ArrowDown")).toBe(true)
      yield* play.expect(rowLocator("r2")).toBeFocused()
      expect(yield* fireDocumentKey("ArrowUp")).toBe(true)
      yield* play.expect(rowLocator("r1")).toBeFocused()
      expect(yield* fireDocumentKey("J")).toBe(true)
      yield* play.expect(rowLocator("r2")).toBeFocused()
      expect(yield* fireDocumentKey("K")).toBe(true)
      yield* play.expect(rowLocator("r1")).toBeFocused()
      expect(scrolls).toHaveLength(6)

      const guardedKeys = [
        fireDocumentKey("j", { editable: true }),
        fireDocumentKey("j", { repeat: true }),
        fireDocumentKey("j", { meta: true }),
        fireDocumentKey("j", { ctrl: true }),
        fireDocumentKey("j", { alt: true }),
        fireDocumentKey("ArrowDown", { alt: true }),
        fireDocumentKey("j", { modal: true }),
        fireDocumentKey("j", { defaultPrevented: true }),
        fireDocumentKey("x")
      ]
      for (const guarded of guardedKeys) {
        expect(yield* guarded).toBe(false)
      }
      yield* play.expect(rowLocator("r1")).toBeFocused()
      expect(scrolls).toHaveLength(6)

      expect(yield* fireDocumentKey("Enter")).toBe(true)
      expect(play.root.emitted).toStrictEqual([
        InboxScreenEvents.SelectedReview({ reviewId: "r2" }),
        InboxScreenEvents.SelectedReview({ reviewId: "r1" }),
        InboxScreenEvents.SelectedReview({ reviewId: "r2" }),
        InboxScreenEvents.SelectedReview({ reviewId: "r1" }),
        InboxScreenEvents.SelectedReview({ reviewId: "r2" }),
        InboxScreenEvents.SelectedReview({ reviewId: "r1" }),
        InboxScreenEvents.RequestedOpenReview({ reviewId: "r1" })
      ])
    }).pipe(Effect.scoped, Effect.provide(layer))
  })

  it.effect("applies every toolbar filter, grouping and order and resets from the empty state", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        reviews: [r1, r2, r3, r4],
        issues,
        initialFilter: initialInboxFilter,
        wide: true
      })
      const textItem = HtmlLocator.role("menuitemcheckbox", {
        name: toolbarLabels.kinds.text
      })

      yield* play.expect(Locator.text("#139 Login (2)")).toExist()
      yield* play.click(scopeButton(toolbarLabels.all))
      yield* play.expect(rowLocator("r3")).toExist()
      yield* play.expect(rowLocator("r4")).toExist()
      yield* play.expect(Locator.text("#140 Settings (2)")).toExist()

      yield* play.click(groupByButton(toolbarLabels.session))
      yield* play.expect(Locator.text("session-139 (1)")).toExist()
      yield* play.expect(Locator.text("session-140 (2)")).toExist()
      yield* play.expect(Locator.text("session-141 (1)")).toExist()
      yield* play.expect(previewTitle("First review")).toExist()

      yield* play.click(kindsTrigger)
      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "true")
      yield* play.click(textItem)
      yield* play.expect(textItem).toHaveAttribute("aria-checked", "true")
      yield* play.expect(rowLocator("r1")).toHaveCount(0)
      yield* play.expect(rowLocator("r2")).toExist()
      yield* play.expect(previewTitle("Second text")).toExist()
      yield* play.focus(textItem)
      yield* play.press("Escape")
      yield* play.expect(kindsTrigger).toHaveAttribute("aria-expanded", "false")

      yield* play.click(sortButton(toolbarLabels.newest))
      yield* play.expect(Locator.text("session-140 (1)")).toExist()

      yield* play.type(search, "missing")
      yield* play.expect(rowLocator("r2")).toHaveCount(0)
      yield* play.expect(previewLocator).toHaveCount(0)
      yield* play.expect(
        Locator.text(screenLabels.list.noMatch)
      ).toExist()
      yield* play.expect(clearButton).toExist()

      yield* play.click(clearButton)
      yield* play.expect(Locator.text("#139 Login (2)")).toExist()
      yield* play.expect(rowLocator("r1")).toExist()
      yield* play.expect(rowLocator("r2")).toExist()
      yield* play.expect(rowLocator("r3")).toHaveCount(0)
      yield* play.expect(rowLocator("r4")).toHaveCount(0)
      yield* play.expect(previewTitle("First review")).toExist()
      yield* play.expect(search).toBeFocused()

      const afterScope: InboxFilter = {
        ...initialInboxFilter,
        scope: "all"
      }
      const afterGroupBy: InboxFilter = {
        ...afterScope,
        groupBy: "session"
      }
      const afterKinds: InboxFilter = {
        ...afterGroupBy,
        kinds: ["text"]
      }
      const afterOrder: InboxFilter = {
        ...afterKinds,
        order: "newest"
      }
      const afterQuery: InboxFilter = {
        ...afterOrder,
        query: "missing"
      }
      expect(play.root.emitted).toStrictEqual([
        InboxScreenEvents.ChangedFilter({ filter: afterScope }),
        InboxScreenEvents.ChangedFilter({ filter: afterGroupBy }),
        InboxScreenEvents.ChangedFilter({ filter: afterKinds }),
        InboxScreenEvents.SelectedReview({ reviewId: "r2" }),
        InboxScreenEvents.ChangedFilter({ filter: afterOrder }),
        InboxScreenEvents.ChangedFilter({ filter: afterQuery }),
        InboxScreenEvents.SelectedReview({ reviewId: null }),
        InboxScreenEvents.ChangedFilter({ filter: initialInboxFilter }),
        InboxScreenEvents.SelectedReview({ reviewId: "r1" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("clears the issue and session filter chips", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        reviews: [r1, r2],
        issues,
        initialFilter: {
          ...initialInboxFilter,
          issueKey: "#139",
          sessionId: "session-140"
        },
        wide: true
      })
      const withoutIssue: InboxFilter = {
        query: "",
        kinds: [],
        sessionId: "session-140",
        scope: "waiting-user",
        groupBy: "issue",
        order: "oldest"
      }

      yield* play.expect(rowLocator("r1")).toHaveCount(0)
      yield* play.expect(rowLocator("r2")).toExist()
      yield* play.expect(clearIssueButton).toExist()
      yield* play.expect(clearSessionButton).toExist()

      yield* play.click(clearIssueButton)
      yield* play.expect(clearIssueButton).toHaveCount(0)
      yield* play.expect(clearSessionButton).toExist()
      yield* play.expect(rowLocator("r2")).toExist()
      yield* play.expect(search).toBeFocused()

      yield* play.click(clearSessionButton)
      yield* play.expect(clearSessionButton).toHaveCount(0)
      yield* play.expect(Locator.className("review-desk-inbox-toolbar-chips"))
        .toHaveCount(0)
      yield* play.expect(rowLocator("r1")).toExist()
      yield* play.expect(rowLocator("r2")).toExist()
      yield* play.expect(search).toBeFocused()

      expect(play.root.emitted).toStrictEqual([
        InboxScreenEvents.ChangedFilter({ filter: withoutIssue }),
        InboxScreenEvents.ChangedFilter({ filter: initialInboxFilter })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the starting empty state and listens to no document keys without a selection", () => {
    const layer = Layer.merge(
      TestHost.layer(),
      Layer.merge(TestHtmlHost.layer(), TestGlobalEvents.layer)
    )
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        reviews: [r3],
        issues,
        initialFilter: initialInboxFilter,
        wide: true
      })

      yield* play.expect(splitLocator).toExist()
      yield* play.expect(previewLocator).toHaveCount(0)
      yield* play.expect(rowLocator("r3")).toHaveCount(0)
      yield* play.expect(
        Locator.text(screenLabels.list.empty)
      ).toExist()
      yield* play.expect(
        Locator.text(screenLabels.list.noMatch)
      ).toHaveCount(0)
      yield* play.expect(clearButton).toHaveCount(0)
      yield* play.expect(
        Locator.className("review-desk-inbox-list-footer")
      ).toExist()

      expect(yield* fireDocumentKey("Enter")).toBe(false)
      expect(yield* fireDocumentKey("j")).toBe(false)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(layer))
  })
})
