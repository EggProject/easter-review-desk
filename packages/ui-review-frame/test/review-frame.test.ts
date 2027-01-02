import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlMount, HtmlSubscription } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestGlobalEvents,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  Review,
  type ReviewStatus
} from "@easter-review-desk/domain-schemas/review"
import {
  ReviewDraftProvider,
  ReviewDraftProviderMessage,
  useReviewDraft
} from "@easter-review-desk/ui-review-draft/review-draft"
import { Tooltip } from "@easter-review-desk/ui-tooltip/tooltip"
import {
  ReviewFrame,
  ReviewFrameStateProvider,
  ReviewQueueEntry,
  useMaximized
} from "../src/review-frame.ts"
import type {
  ReviewFrameLabels,
  ReviewFrameLayout,
  ReviewFramePopup
} from "../src/review-frame.ts"
import { navigationKeyIntent } from "../src/navigation.ts"
import type { NavigationKeyPayload } from "../src/navigation.ts"
import { waitingNeighbours } from "../src/status.ts"

const labels: ReviewFrameLabels = {
  back: "Back",
  kind: "Single",
  status: "Waiting for you",
  full: "Full screen",
  fullHint: "Show the viewer on the whole screen",
  exit: "Exit full screen",
  escape: "Esc",
  queue: "Waiting queue",
  previous: "Previous waiting item",
  next: "Next waiting item",
  resize: "Resize panels",
  resizeMarks: "Resize marks"
}

const layout: ReviewFrameLayout = {
  viewerPct: 68,
  viewerMinPct: 28,
  sideMinPx: 210,
  upperPct: 55,
  upperMinPct: 20
}

const shot = {
  id: "shot-1",
  src: "/media/shot-1.png",
  width: 800,
  measuredWidth: 800,
  height: 600,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
}

interface ReviewOverrides {
  readonly status?: ReviewStatus
  readonly createdAt?: string
  readonly title?: string
}

const makeReview = (id: string, overrides: ReviewOverrides = {}): Review => {
  const base = {
    id,
    title: overrides.title ?? `Review ${id}`,
    question: "Is the layout right?",
    issueKey: "#134",
    sessionId: "session-134",
    page: "review",
    tags: [],
    status: overrides.status ?? "waiting-user",
    createdAt: overrides.createdAt ?? "2026-01-01T00:00:00.000Z",
    rounds: [],
    options: [],
    markers: [],
    comments: []
  }
  return {
    ...base,
    kind: "single",
    sides: [{ id: "a", label: "Result", shots: [shot] }]
  }
}

const r1 = makeReview("r1", {
  title: "First review",
  createdAt: "2026-01-01T00:00:00.000Z"
})
const r2 = makeReview("r2", {
  title: "Second review",
  createdAt: "2026-01-02T00:00:00.000Z"
})
const r3 = makeReview("r3", {
  title: "Third review",
  createdAt: "2026-01-03T00:00:00.000Z"
})
const decided = makeReview("d1", {
  title: "Closed review",
  status: "decided",
  createdAt: "2026-01-04T00:00:00.000Z"
})

const waitingQueue = [r1, r2, r3]

const DraftMessage = UiSchema.TaggedEnum({ Picked: {} })

const DraftControls = Html.component({
  name: "DraftControls",
  props: Schema.Struct({ optionId: Schema.String }),
  model: Schema.Null,
  message: DraftMessage,
  reads: { reviewDraft: ReviewDraftProvider }
}).make({
  init: () => null,
  update: {
    Picked: ($) =>
      $.send(
        ReviewDraftProvider,
        ReviewDraftProviderMessage.SelectedOption({
          optionId: $.props.optionId
        })
      )
  },
  view: (h) =>
    h.div.class("test-draft").children(
      h.output
        .attr("data-testid", "draft-value")
        .children(useReviewDraft(h).optionId ?? "none"),
      h.button
        .attr("data-testid", "pick-draft")
        .on("click", DraftMessage.Picked())
        .children("Pick option")
    )
})

const MaximizedReader = Html.component({
  name: "MaximizedReader",
  model: Schema.Null,
  message: Schema.Never,
  reads: { reviewFrame: ReviewFrameStateProvider }
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.output
      .attr("data-testid", "maximized-state")
      .children(useMaximized(h) ? "maximized" : "normal")
})

const EmbeddedListMessage = UiSchema.TaggedEnum({
  PressedEdit: {},
  CancelledEdit: {}
})

// Stands in for the shared mark list, whose document keydown subscription
// cancels Escape while a mark is being edited.
const EmbeddedList = Html.component({
  name: "EmbeddedList",
  props: Schema.Struct({ cancelKey: Schema.String }),
  model: Schema.Struct({ editing: Schema.Boolean }),
  message: EmbeddedListMessage
}).make({
  init: () => ({ editing: false }),
  update: {
    PressedEdit: ($) => $.evolve({ editing: true }),
    CancelledEdit: ($) => $.evolve({ editing: false })
  },
  subscriptions: ({ model, props }) =>
    model.editing
      ? [
          HtmlSubscription.onDocument(
            "keydown",
            ({
              key,
              composing,
              repeat,
              ctrl,
              meta,
              editable,
              defaultPrevented,
              modal
            }) => {
              if (
                composing || repeat || ctrl || meta || editable ||
                defaultPrevented || modal
              ) {
                return undefined
              }
              if (key.toLowerCase() !== props.cancelKey.toLowerCase()) {
                return undefined
              }
              return EmbeddedListMessage.CancelledEdit()
            },
            { preventDefault: true }
          )
        ]
      : [],
  view: (h, model) =>
    h.div
      .attr("data-testid", "embedded-list")
      .children(
        h.ul
          .attr("data-testid", "embedded-list-notes")
          .children(h.li.children("Check contrast")),
        h.span
          .attr("data-testid", "embedded-list-state")
          .children(model.editing ? "editing" : "idle"),
        h.button
          .attr("data-testid", "embed-edit")
          .on("click", EmbeddedListMessage.PressedEdit())
          .children("Edit note")
      )
})

const EmbeddedTooltip = Html.component({
  name: "EmbeddedTooltip",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div
      .attr("data-testid", "embedded-tooltip")
      .children(
        Tooltip(h, {
          props: { delay: 0 },
          view: (tooltip) =>
            h.div.children(
              tooltip
                .trigger(
                  h.button
                    .attr("id", "embedded-tip-trigger")
                    .attr("aria-label", "Embedded hint")
                )
                .children("?"),
              tooltip.positioner(h.div).children(
                tooltip.popup(h.div).children(
                  tooltip.arrow(h.div),
                  "Embedded tooltip"
                )
              )
            )
        })
      )
})

const HarnessMessage = UiSchema.TaggedEnum({
  FrameRequestedOpen: { reviewId: Schema.String },
  FrameRequestedBack: {},
  ContentPressed: {}
})

const HarnessEvents = UiSchema.TaggedEnum({
  RequestedOpenReview: { reviewId: Schema.String },
  RequestedBack: {},
  ContentPressed: {}
})

const HarnessProps = Schema.Struct({
  review: Review,
  reviews: Schema.Array(ReviewQueueEntry),
  wide: Schema.Boolean,
  content: Schema.String,
  panel: Schema.String,
  ownScroll: Schema.optional(Schema.Boolean),
  lowerPanel: Schema.optional(Schema.Boolean),
  lowerText: Schema.optional(Schema.String),
  focusReady: Schema.optional(Schema.Boolean),
  embedded: Schema.optional(Schema.Boolean),
  popup: Schema.optional(
    Schema.Struct({
      sideOffset: Schema.optional(Schema.Number),
      alignOffset: Schema.optional(Schema.Number)
    })
  )
})
type HarnessProps = typeof HarnessProps.Type

const Harness = Html.component({
  name: "ReviewFrameHarness",
  props: HarnessProps,
  model: Schema.Null,
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: () => null,
  update: {
    FrameRequestedOpen: ($, { reviewId }) =>
      $.emit(HarnessEvents.RequestedOpenReview({ reviewId })),
    FrameRequestedBack: ($) => $.emit(HarnessEvents.RequestedBack()),
    ContentPressed: ($) => $.emit(HarnessEvents.ContentPressed())
  },
  view: (h) => {
    const props = h.props
    return ReviewFrame(h, {
      review: props.review,
      reviews: props.reviews,
      wide: props.wide,
      layout,
      labels,
      formatPosition: (position, total) =>
        `${String(position)} / ${String(total)}`,
      formatWaiting: (count) => `${String(count)} waiting`,
      ownScroll: props.ownScroll === true,
      ...(props.focusReady === undefined
        ? {}
        : { focusReady: props.focusReady }),
      ...(props.popup === undefined ? {} : { popup: props.popup }),
      ...(props.lowerPanel === true
        ? {
            lowerPanel: h.div
              .attr("data-testid", "lower-content")
              .children(props.lowerText ?? "Lower content")
          }
        : {}),
      onEmit: {
        RequestedOpenReview: ({ reviewId }) =>
          HarnessMessage.FrameRequestedOpen({ reviewId }),
        RequestedBack: () => HarnessMessage.FrameRequestedBack()
      },
      children: h.div.class("test-content").children(
        h.span
          .attr("data-testid", "viewer-content")
          .children(props.content),
        h.button
          .attr("data-testid", "viewer-action")
          .on("click", HarnessMessage.ContentPressed())
          .children("Act on content"),
        DraftControls(h, { props: { optionId: "compact" } }),
        MaximizedReader(h, {}),
        ...(props.embedded === true
          ? [
              EmbeddedList(h, { props: { cancelKey: "Escape" } }),
              EmbeddedTooltip(h, {})
            ]
          : [])
      ),
      panel: h.div.class("test-panel").children(
        h.span.attr("data-testid", "panel-content").children(props.panel)
      )
    })
  }
})

interface FrameInput {
  readonly review: Review
  readonly reviews: ReadonlyArray<ReviewQueueEntry>
  readonly wide?: boolean
  readonly content?: string
  readonly panel?: string
  readonly ownScroll?: boolean
  readonly lowerPanel?: boolean
  readonly lowerText?: string
  readonly focusReady?: boolean
  readonly embedded?: boolean
  readonly popup?: ReviewFramePopup
}

const frameProps = (input: FrameInput): HarnessProps => ({
  review: input.review,
  reviews: input.reviews,
  wide: input.wide ?? true,
  content: input.content ?? "Viewer content",
  panel: input.panel ?? "Marks panel",
  ...(input.ownScroll === undefined ? {} : { ownScroll: input.ownScroll }),
  ...(input.lowerPanel === undefined ? {} : { lowerPanel: input.lowerPanel }),
  ...(input.lowerText === undefined ? {} : { lowerText: input.lowerText }),
  ...(input.focusReady === undefined ? {} : { focusReady: input.focusReady }),
  ...(input.embedded === undefined ? {} : { embedded: input.embedded }),
  ...(input.popup === undefined ? {} : { popup: input.popup })
})

const openEvent = (reviewId: string) =>
  HarnessEvents.RequestedOpenReview({ reviewId })
const backEvent = () => HarnessEvents.RequestedBack()

const backButton = HtmlLocator.role("button", { name: labels.back })
const maximizeButton = HtmlLocator.role("button", { name: labels.full })
const exitButton = HtmlLocator.role("button", {
  name: new RegExp(`^${labels.exit}`)
})
const previousButton = HtmlLocator.role("button", { name: labels.previous })
const nextButton = HtmlLocator.role("button", { name: labels.next })
const queueNavigation = HtmlLocator.role("navigation", { name: labels.queue })
const outerSeparator = HtmlLocator.role("separator", {
  name: labels.resize
})
const marksSeparator = HtmlLocator.role("separator", {
  name: labels.resizeMarks
})
const side = Locator.className("review-desk-review-frame-side")
const maximizedViewer = Locator.className(
  "review-desk-review-frame-viewer-maximized"
)
const narrowColumns = Locator.className(
  "review-desk-review-frame-columns-narrow"
)
const narrowMarks = Locator.className("review-desk-review-frame-marks-narrow")
const draftValue = Locator.testId("draft-value")
const viewerContent = Locator.testId("viewer-content")
const panelContent = Locator.testId("panel-content")
const lowerContent = Locator.testId("lower-content")
const maximizedState = Locator.testId("maximized-state")
const viewer = Locator.className("review-desk-review-frame-viewer")
const embeddedListState = Locator.testId("embedded-list-state")
const embeddedTooltip = Locator.testId("embedded-tooltip")
const embeddedTooltipTrigger = Locator.inside(
  embeddedTooltip,
  HtmlLocator.role("button", { name: "Embedded hint" })
)
const embeddedTooltipContent = Locator.inside(
  embeddedTooltip,
  Locator.attr("data-slot", "tooltip-content")
)

const measured = Layer.merge(
  TestHost.layer(),
  TestHtmlHost.layer({
    measure: () => ({
      x: 0,
      y: 0,
      width: 1000,
      height: 600,
      top: 0,
      right: 1000,
      bottom: 600,
      left: 0
    })
  })
)

const keyEvents = Layer.merge(TestHost.layer(), TestGlobalEvents.layer)

interface PressDetails {
  readonly ctrl?: boolean | undefined
  readonly meta?: boolean | undefined
  readonly alt?: boolean | undefined
  readonly repeat?: boolean | undefined
  readonly editable?: boolean | undefined
  readonly modal?: boolean | undefined
}

// Fires the key as a browser does: the document capture and bubble listeners
// run first, then the window listeners see whether the document cancelled it.
const pressKey = (key: string, details: PressDetails = {}) =>
  Effect.gen(function*() {
    const ctrl = details.ctrl ?? false
    const meta = details.meta ?? false
    const alt = details.alt ?? false
    const repeat = details.repeat ?? false
    const editable = details.editable ?? false
    const modal = details.modal ?? false
    const prevented = yield* TestGlobalEvents.fire("document", "keydown", {
      key,
      ctrl,
      meta,
      alt,
      repeat,
      editable,
      modal
    })
    yield* TestGlobalEvents.fire("window", "keydown", {
      key,
      ctrl,
      meta,
      alt,
      repeat,
      editable,
      modal,
      defaultPrevented: prevented
    })
    yield* TestHost.settle
  })

describe("ReviewFrame", () => {
  it.effect("renders the header, badges, labels, slots and draft wiring", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({
          review: r2,
          reviews: waitingQueue,
          content: "Picture viewer",
          panel: "Marks list"
        })
      )
      const title = HtmlLocator.role("heading", {
        level: 1,
        name: r2.title
      })

      yield* play.expect(title).toExist()
      yield* play.expect(title).toBeFocused()
      yield* play.expect(title).toHaveAttribute("tabindex", "-1")
      yield* play.expect(backButton).toExist()
      yield* play.expect(backButton).toHaveAttribute("data-slot", "button")
      yield* play.expect(Locator.inside(backButton, Locator.tag("svg")))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "badge")).toHaveCount(4)
      yield* play.expect(
        Locator.and(Locator.attr("data-slot", "badge"), Locator.text(labels.kind))
      ).toHaveAttribute("data-variant", "secondary")
      yield* play.expect(
        Locator.and(Locator.attr("data-slot", "badge"), Locator.text(r2.issueKey))
      ).toHaveAttribute("data-variant", "outline")
      yield* play.expect(
        Locator.and(
          Locator.attr("data-slot", "badge"),
          Locator.text(r2.sessionId)
        )
      ).toHaveAttribute("data-variant", "outline")
      yield* play.expect(
        Locator.and(
          Locator.attr("data-slot", "badge"),
          Locator.text(labels.status)
        )
      ).toHaveAttribute("data-variant", "secondary")
      yield* play.expect(maximizeButton).toExist()
      yield* play.expect(maximizeButton).toHaveAttribute("aria-describedby")
      yield* play.expect(Locator.attr("data-slot", "tooltip-content"))
        .toHaveText(labels.fullHint)
      yield* play.expect(viewerContent).toHaveText("Picture viewer")
      yield* play.expect(panelContent).toHaveText("Marks list")
      yield* play.expect(queueNavigation).toExist()
      yield* play.expect(previousButton).toBeEnabled()
      yield* play.expect(nextButton).toBeEnabled()
      yield* play.expect(Locator.inside(queueNavigation, Locator.tag("span")))
        .toHaveText("2 / 3")
      yield* play.expect(draftValue).toHaveText("none")

      yield* play.click(Locator.testId("pick-draft"))
      yield* play.expect(draftValue).toHaveText("compact")
      yield* play.click(Locator.testId("viewer-action"))
      expect(play.root.emitted).toStrictEqual([HarnessEvents.ContentPressed()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("navigates the waiting queue and every edge of the queue", () =>
    Effect.gen(function*() {
      const middle = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: r2, reviews: [r3, decided, r1, r2] })
      )
      yield* middle.click(previousButton)
      yield* middle.click(nextButton)
      expect(middle.root.emitted).toStrictEqual([
        openEvent("r1"),
        openEvent("r3")
      ])

      const first = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: r1, reviews: waitingQueue })
      )
      yield* first.expect(previousButton).toBeDisabled()
      yield* first.expect(nextButton).toBeEnabled()
      yield* first.click(nextButton)
      expect(first.root.emitted).toStrictEqual([openEvent("r2")])

      const last = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: r3, reviews: waitingQueue })
      )
      yield* last.expect(previousButton).toBeEnabled()
      yield* last.expect(nextButton).toBeDisabled()
      yield* last.click(previousButton)
      expect(last.root.emitted).toStrictEqual([openEvent("r2")])

      const single = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: r2, reviews: [r2] })
      )
      yield* single.expect(previousButton).toBeDisabled()
      yield* single.expect(nextButton).toBeDisabled()
      yield* single.expect(
        Locator.inside(queueNavigation, Locator.tag("span"))
      ).toHaveText("1 / 1")
      expect(single.root.emitted).toStrictEqual([])

      const closed = yield* HtmlPlay.make(
        Harness,
        frameProps({
          review: decided,
          reviews: [r3, decided, r1, r2],
          content: "Closed content"
        })
      )
      yield* closed.expect(
        HtmlLocator.role("heading", { level: 1, name: decided.title })
      ).toExist()
      yield* closed.expect(previousButton).toHaveCount(0)
      yield* closed.expect(Locator.inside(queueNavigation, Locator.tag("span")))
        .toHaveText("3 waiting")
      yield* closed.expect(nextButton).toBeEnabled()
      yield* closed.click(nextButton)
      expect(closed.root.emitted).toStrictEqual([openEvent("r1")])

      const empty = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: decided, reviews: [decided] })
      )
      yield* empty.expect(Locator.inside(queueNavigation, Locator.tag("span")))
        .toHaveText("0 waiting")
      yield* empty.expect(nextButton).toBeDisabled()
      expect(empty.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports back and the queue keys, ignoring guarded keys", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: r2, reviews: waitingQueue })
      )

      yield* play.click(backButton)
      yield* pressKey("[")
      yield* pressKey("]")
      yield* pressKey("Escape")
      expect(play.root.emitted).toStrictEqual([
        backEvent(),
        openEvent("r1"),
        openEvent("r3"),
        backEvent()
      ])

      const guarded = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: r2, reviews: waitingQueue })
      )
      yield* pressKey("[", { editable: true })
      yield* pressKey("]", { repeat: true })
      yield* pressKey("[", { meta: true })
      yield* pressKey("]", { ctrl: true })
      yield* pressKey("b", { alt: true })
      yield* pressKey("Escape", { modal: true })
      expect(guarded.root.emitted).toStrictEqual([])
      yield* pressKey("[", { alt: true, ctrl: true })
      expect(guarded.root.emitted).toStrictEqual([openEvent("r1")])
      yield* guarded.focus(Locator.testId("viewer-action"))
      yield* pressKey("]")
      expect(guarded.root.emitted).toStrictEqual([openEvent("r1"), openEvent("r3")])

      const first = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: r1, reviews: waitingQueue })
      )
      yield* pressKey("[")
      expect(first.root.emitted).toStrictEqual([])
      yield* pressKey("]")
      expect(first.root.emitted).toStrictEqual([openEvent("r2")])

      const closed = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: decided, reviews: [r3, decided, r1, r2] })
      )
      yield* pressKey("]")
      expect(closed.root.emitted).toStrictEqual([openEvent("r1")])
    }).pipe(Effect.scoped, Effect.provide(keyEvents))
  )

  it.effect("enters full screen, focuses the exit button and restores the focus", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({ review: r2, reviews: waitingQueue })
      )

      yield* play.expect(maximizedState).toHaveText("normal")
      yield* play.click(maximizeButton)
      yield* play.expect(
        HtmlLocator.role("heading", { level: 2, name: r2.title })
      ).toExist()
      yield* play.expect(exitButton).toBeFocused()
      yield* play.expect(maximizedState).toHaveText("maximized")
      yield* play.expect(
        Locator.inside(exitButton, Locator.attr("data-slot", "kbd"))
      ).toHaveText(labels.escape)
      yield* play.expect(maximizedViewer).toExist()
      yield* play.expect(side).toHaveAttribute("inert")
      yield* play.expect(side).toHaveAttribute("aria-hidden", "true")
      yield* play.expect(
        Locator.className("review-desk-review-frame-side-maximized")
      ).toExist()

      yield* pressKey("[")
      expect(play.root.emitted).toStrictEqual([openEvent("r1")])
      yield* play.expect(maximizedState).toHaveText("maximized")

      yield* pressKey("Escape")
      yield* play.expect(HtmlLocator.role("heading", { level: 2 })).toHaveCount(0)
      yield* play.expect(maximizedViewer).toHaveCount(0)
      yield* play.expect(maximizedState).toHaveText("normal")
      yield* play.expect(side).toHaveAttribute("inert", false)
      yield* play.expect(side).toHaveAttribute("aria-hidden", false)
      yield* play.expect(maximizeButton).toBeFocused()
      expect(play.root.emitted).toStrictEqual([openEvent("r1")])

      yield* play.click(maximizeButton)
      yield* play.expect(maximizedState).toHaveText("maximized")
      yield* play.click(exitButton)
      yield* play.expect(exitButton).toHaveCount(0)
      yield* play.expect(maximizedState).toHaveText("normal")
      yield* play.expect(maximizeButton).toBeFocused()

      yield* play.click(backButton)
      expect(play.root.emitted).toStrictEqual([
        openEvent("r1"),
        backEvent()
      ])
    }).pipe(Effect.scoped, Effect.provide(keyEvents))
  )

  it.effect("lays out wide panels, the lower panel and the configured limits", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({
          review: r2,
          reviews: waitingQueue,
          wide: true,
          lowerPanel: true,
          lowerText: "Lower marks",
          ownScroll: true
        })
      )

      yield* play.expect(
        Locator.className("review-desk-review-frame-wide")
      ).toExist()
      yield* play.expect(narrowColumns).toHaveCount(0)
      yield* play.expect(Locator.attr("data-slot", "resizable-panel-group"))
        .toHaveCount(2)
      yield* play.expect(Locator.attr("data-slot", "resizable-panel"))
        .toHaveCount(4)
      yield* play.expect(Locator.className("review-desk-review-frame-viewer"))
        .toExist()
      yield* play.expect(
        Locator.className("review-desk-review-frame-viewer-scroll")
      ).toHaveAttribute("class", /review-desk-review-frame-own-scroll/u)
      yield* play.expect(
        Locator.className("review-desk-review-frame-lower-scroll")
      ).toExist()
      yield* play.expect(lowerContent).toHaveText("Lower marks")
      yield* play.expect(panelContent).toHaveText("Marks panel")
      yield* play.expect(
        Locator.and(Locator.attr("data-slot", "resizable-panel"), Locator.attr("data-size", "68"))
      ).toHaveAttribute("data-index", "0")
      yield* play.expect(Locator.attr("data-size", "32")).toExist()
      yield* play.expect(Locator.attr("data-size", "55")).toExist()
      yield* play.expect(Locator.attr("data-size", "45")).toExist()

      yield* play.mounted(HtmlMount.Size, { width: 1000, height: 600 })
      yield* play.expect(outerSeparator).toHaveAttributes({
        "aria-orientation": "vertical",
        "aria-valuenow": "68",
        "aria-valuemin": "28",
        "aria-valuemax": "79",
        "aria-disabled": false,
        tabindex: "0"
      })
      yield* play.expect(
        Locator.className("review-desk-review-frame-marks")
      ).toHaveAttributes({
        "data-slot": "resizable-panel-group",
        "aria-orientation": "vertical"
      })
      yield* play.expect(marksSeparator).toHaveAttributes({
        "aria-orientation": "horizontal",
        "aria-valuenow": "55",
        "aria-valuemin": "20",
        "aria-valuemax": "80",
        "aria-disabled": false,
        tabindex: "0"
      })

      yield* play.focus(outerSeparator)
      yield* play.keydown(outerSeparator, "ArrowLeft")
      yield* play.expect(outerSeparator).toHaveAttribute("aria-valuenow", "63")
      yield* play.expect(Locator.attr("data-size", "63")).toExist()
      yield* play.expect(Locator.attr("data-size", "37")).toExist()
      yield* play.keydown(outerSeparator, "Home")
      yield* play.expect(outerSeparator).toHaveAttribute("aria-valuenow", "28")
      yield* play.keydown(outerSeparator, "End")
      yield* play.expect(outerSeparator).toHaveAttribute("aria-valuenow", "79")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(measured))
  )

  it.effect("shows the side panel without a lower panel when none is given", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({
          review: r2,
          reviews: waitingQueue,
          wide: true
        })
      )

      yield* play.expect(Locator.attr("data-slot", "resizable-panel"))
        .toHaveCount(2)
      yield* play.expect(marksSeparator).toHaveCount(0)
      yield* play.expect(lowerContent).toHaveCount(0)
      yield* play.expect(panelContent).toHaveText("Marks panel")
      yield* play.expect(
        Locator.className("review-desk-review-frame-viewer-scroll")
      ).toHaveAttribute("class", /review-desk-review-frame-fill/u)
      yield* play.expect(
        Locator.className("review-desk-review-frame-own-scroll")
      ).toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(measured))
  )

  it.effect("uses the narrow layout and shows the lower panel under the viewer", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({
          review: r2,
          reviews: waitingQueue,
          wide: false,
          lowerPanel: true,
          lowerText: "Lower marks"
        })
      )

      yield* play.expect(narrowColumns).toExist()
      yield* play.expect(
        Locator.className("review-desk-review-frame-wide")
      ).toHaveCount(0)
      yield* play.expect(narrowMarks).toExist()
      yield* play.expect(
        Locator.className("review-desk-review-frame-side-narrow")
      ).toExist()
      yield* play.expect(outerSeparator).toHaveAttributes({
        "aria-disabled": "true",
        tabindex: false
      })
      yield* play.expect(marksSeparator).toHaveCount(0)
      yield* play.expect(Locator.attr("data-slot", "resizable-panel-group"))
        .toHaveCount(2)
      yield* play.expect(Locator.attr("data-slot", "resizable-panel"))
        .toHaveCount(3)
      yield* play.expect(
        HtmlLocator.role("heading", { level: 1, name: r2.title })
      ).toBeFocused()
      yield* play.expect(viewerContent).toHaveText("Viewer content")
      yield* play.expect(panelContent).toHaveText("Marks panel")
      yield* play.expect(lowerContent).toHaveText("Lower marks")
      yield* play.expect(Locator.inside(viewer, lowerContent)).toExist()
      const scrollingContent = Locator.inside(
        Locator.className("review-desk-review-frame-viewer-scroll"),
        Locator.attr("data-slot", "scroll-area-content")
      )
      yield* play.click(maximizeButton)
      yield* play.expect(Locator.inside(scrollingContent, lowerContent)).toExist()
      yield* play.expect(Locator.inside(scrollingContent, viewerContent)).toExist()
      yield* play.expect(Locator.inside(side, lowerContent)).toHaveCount(0)
      yield* play.expect(
        Locator.inside(
          viewer,
          Locator.className("review-desk-review-frame-lower-narrow")
        )
      ).toExist()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(measured))
  )

  it.effect("replaces the slots and resets the draft and full screen on a review change", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({
          review: r2,
          reviews: waitingQueue,
          content: "First viewer",
          panel: "First marks"
        })
      )

      yield* play.click(maximizeButton)
      yield* play.click(Locator.testId("pick-draft"))
      yield* play.expect(draftValue).toHaveText("compact")
      yield* play.expect(maximizedViewer).toExist()
      yield* play.expect(maximizedState).toHaveText("maximized")

      play.root.setProps(
        frameProps({
          review: r1,
          reviews: waitingQueue,
          content: "Second viewer",
          panel: "Second marks"
        })
      )

      yield* play.expect(viewerContent).toHaveText("Second viewer")
      yield* play.expect(panelContent).toHaveText("Second marks")
      yield* play.expect(
        HtmlLocator.role("heading", { level: 1, name: r1.title })
      ).toBeFocused()
      yield* play.expect(HtmlLocator.role("heading", { level: 2 })).toHaveCount(0)
      yield* play.expect(maximizedViewer).toHaveCount(0)
      yield* play.expect(maximizedState).toHaveText("normal")
      yield* play.expect(draftValue).toHaveText("none")
      yield* play.expect(Locator.inside(queueNavigation, Locator.tag("span")))
        .toHaveText("1 / 3")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the selection for the current round and clears it on a new one", () =>
    Effect.gen(function*() {
      const first = { n: 1, at: r1.createdAt, summary: "First" }
      const second = { ...first, n: 2, summary: "Second" }
      const props = (rounds: Review["rounds"]) =>
        frameProps({ review: { ...r1, rounds }, reviews: waitingQueue })
      const play = yield* HtmlPlay.make(Harness, props([first]))
      yield* play.click(Locator.testId("pick-draft"))
      play.root.setProps(props([{ ...first, summary: "Revised" }]))
      yield* play.expect(draftValue).toHaveText("compact")
      play.root.setProps(props([first, second]))
      yield* play.expect(draftValue).toHaveText("none")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("waits for the caller's readiness before focusing the title", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({
          review: r2,
          reviews: waitingQueue,
          focusReady: false
        })
      )
      const secondTitle = HtmlLocator.role("heading", {
        level: 1,
        name: r2.title
      })

      yield* play.expect(secondTitle).toExist()
      yield* play.expect(secondTitle).toBeFocused(false)

      play.root.setProps(
        frameProps({ review: r2, reviews: waitingQueue, focusReady: false })
      )
      yield* play.expect(secondTitle).toBeFocused(false)

      play.root.setProps(
        frameProps({ review: r2, reviews: waitingQueue, focusReady: true })
      )
      yield* play.expect(secondTitle).toBeFocused()

      play.root.setProps(
        frameProps({ review: r1, reviews: waitingQueue, focusReady: false })
      )
      const firstTitle = HtmlLocator.role("heading", {
        level: 1,
        name: r1.title
      })
      yield* play.expect(firstTitle).toExist()
      yield* play.expect(firstTitle).toBeFocused(false)

      play.root.setProps(
        frameProps({ review: r1, reviews: waitingQueue, focusReady: true })
      )
      yield* play.expect(firstTitle).toBeFocused()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("does not take Escape from an inner document listener beside the embedded tooltip", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        frameProps({
          review: r2,
          reviews: waitingQueue,
          embedded: true
        })
      )
      const title = HtmlLocator.role("heading", { level: 1, name: r2.title })

      yield* play.focus(embeddedTooltipTrigger)
      yield* play.expect(embeddedTooltipContent).toHaveAttribute("data-open")
      yield* play.click(Locator.testId("embed-edit"))
      yield* play.expect(embeddedListState).toHaveText("editing")
      yield* play.focus(embeddedTooltipTrigger)
      yield* play.expect(embeddedTooltipContent).toHaveAttribute("data-open")

      const prevented = yield* TestGlobalEvents.fire("document", "keydown", {
        key: "Escape"
      })
      expect(prevented).toBe(true)
      yield* TestGlobalEvents.fire("window", "keydown", {
        key: "Escape",
        ctrl: false,
        meta: false,
        alt: false,
        repeat: false,
        editable: false,
        defaultPrevented: prevented
      })
      yield* TestHost.settle

      yield* play.expect(embeddedListState).toHaveText("idle")
      yield* play.expect(title).toExist()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.blur(embeddedTooltipTrigger)
      yield* play.expect(embeddedTooltipContent).toHaveAttribute("data-closed")
      yield* pressKey("Escape")
      expect(play.root.emitted).toStrictEqual([backEvent()])
    }).pipe(Effect.scoped, Effect.provide(keyEvents))
  )
})

describe("review frame rules", () => {
  it("finds the waiting neighbours in oldest-first order and every edge", () => {
    const entry = (
      id: string,
      status: ReviewStatus,
      createdAt: string
    ): ReviewQueueEntry => ({ id, status, createdAt })
    const entries = [
      entry("c", "waiting-user", "2026-01-03T00:00:00.000Z"),
      entry("d", "decided", "2026-01-04T00:00:00.000Z"),
      entry("a", "waiting-user", "2026-01-01T00:00:00.000Z"),
      entry("agent", "waiting-agent", "2026-01-02T00:00:00.000Z"),
      entry("b", "waiting-user", "2026-01-02T00:00:00.000Z")
    ]

    expect(waitingNeighbours(entries, "b")).toStrictEqual({
      index: 1,
      total: 3,
      previousId: "a",
      nextId: "c"
    })
    expect(waitingNeighbours(entries, "a")).toStrictEqual({
      index: 0,
      total: 3,
      nextId: "b"
    })
    expect(waitingNeighbours(entries, "c")).toStrictEqual({
      index: 2,
      total: 3,
      previousId: "b"
    })
    expect(waitingNeighbours(entries, "d")).toStrictEqual({
      index: -1,
      total: 3,
      nextId: "a"
    })
    expect(waitingNeighbours([entry("d", "decided", "2026-01-04T00:00:00.000Z")], "d"))
      .toStrictEqual({ index: -1, total: 0 })
    expect(waitingNeighbours([entry("a", "waiting-user", "2026-01-01T00:00:00.000Z")], "a"))
      .toStrictEqual({ index: 0, total: 1 })
  })

  it("maps the screen keys and filters guarded key events", () => {
    const base = {
      ctrl: false,
      meta: false,
      alt: false,
      repeat: false,
      defaultPrevented: false,
      modal: false,
      editable: false
    }
    const intent = (
      key: string,
      overrides: Partial<Omit<NavigationKeyPayload, "key">> = {}
    ) => navigationKeyIntent({ ...base, key, ...overrides })

    expect(intent("[")).toBe("previous")
    expect(intent("]")).toBe("next")
    expect(intent("Escape")).toBe("back")
    expect(intent("escape")).toBe("back")
    expect(intent("ESCAPE")).toBe("back")
    expect(intent("x")).toBeUndefined()
    expect(intent("{")).toBeUndefined()
    expect(intent("[", { alt: true })).toBe("previous")
    expect(intent("Escape", { alt: true })).toBeUndefined()
    expect(intent("[", { alt: true, ctrl: true })).toBe("previous")
    expect(intent("b", { alt: true })).toBeUndefined()
    expect(intent("[", { ctrl: true })).toBeUndefined()
    expect(intent("[", { meta: true })).toBeUndefined()
    expect(intent("]", { repeat: true })).toBeUndefined()
    expect(intent("[", { editable: true })).toBeUndefined()
    expect(intent("Escape", { modal: true })).toBeUndefined()
    expect(intent("[", { defaultPrevented: true })).toBeUndefined()
  })
})
