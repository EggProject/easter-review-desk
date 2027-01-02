import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import {
  BatchProgress,
  BatchToolbar,
  BatchToolbarEvents,
  BatchToolbarLabels,
  BatchWidth,
  FrameGrid,
  FrameGridEvents,
  FrameGridLabels,
  Verdict,
  VerdictLabels
} from "../src/batch-parts.ts"

const StaticMessage = UiSchema.TaggedEnum({ Noop: {} })

const verdictLabels: VerdictLabels = {
  ok: "OK",
  needsChange: "Change needed"
}

const toolbarLabels: BatchToolbarLabels = {
  width: "Image width",
  all: "All"
}

const gridLabels: FrameGridLabels = {
  empty: "No image to display",
  active: "Active",
  select: "Select",
  verdict: verdictLabels
}

const makeShot = (id: string, width: number): Shot => ({
  id,
  src: "/media/" + id + ".png",
  width,
  measuredWidth: width,
  height: 480,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
})

interface FrameDetails {
  readonly verdict?: "ok" | "change"
  readonly note?: string
}

const makeFrame = (
  id: string,
  page: string,
  width: number,
  details: FrameDetails = {}
): Frame => ({
  id,
  page,
  shot: makeShot(id, width),
  ...(details.verdict === undefined ? {} : { verdict: details.verdict }),
  ...(details.note === undefined ? {} : { note: details.note })
})

const makeReview = (first: Frame, ...rest: Frame[]): BatchReview => ({
  id: "review-batch",
  kind: "batch",
  title: "Batch review",
  question: "Check every page",
  issueKey: "#135",
  sessionId: "session-135",
  page: "batch",
  tags: [],
  status: "waiting-user",
  createdAt: "2026-01-01T00:00:00.000Z",
  rounds: [],
  options: [],
  markers: [],
  comments: [],
  frames: [first, ...rest]
})

const BatchProgressHarness = Html.component({
  name: "BatchProgressHarness",
  props: Schema.Struct({ review: Batch, label: Schema.String }),
  model: Schema.Null,
  message: StaticMessage
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    BatchProgress(h, { review: h.props.review, label: h.props.label })
})

const RichLabelMessage = UiSchema.TaggedEnum({ PressedLabel: {} })
const RichLabelEvents = UiSchema.TaggedEnum({ LabelPressed: {} })

const RichLabelHarness = Html.component({
  name: "BatchProgressRichLabelHarness",
  props: Schema.Struct({ review: Batch }),
  model: Schema.Null,
  message: RichLabelMessage,
  events: RichLabelEvents
}).make({
  init: () => null,
  update: {
    PressedLabel: ($) => $.emit(RichLabelEvents.LabelPressed())
  },
  view: (h) =>
    BatchProgress(h, {
      review: h.props.review,
      label: h.button
        .class("batch-progress-label-button")
        .on("click", RichLabelMessage.PressedLabel())
        .children("Open progress details")
    })
})

const VerdictHarness = Html.component({
  name: "VerdictHarness",
  props: Schema.Struct({ frame: Frame, labels: VerdictLabels }),
  model: Schema.Null,
  message: StaticMessage
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(Verdict(h, { frame: h.props.frame, labels: h.props.labels }))
})

const ToolbarHarnessEvents = UiSchema.TaggedEnum({
  RequestedWidth: { width: BatchWidth }
})

const ToolbarHarnessMessage = UiSchema.TaggedEnum({
  RequestedWidth: { width: BatchWidth }
})

const ToolbarHarnessProps = Schema.Struct({
  review: Batch,
  initialWidth: BatchWidth,
  disabled: Schema.Boolean,
  labels: BatchToolbarLabels,
  progressLabel: Schema.String
})

const ToolbarHarness = Html.component({
  name: "BatchToolbarHarness",
  props: ToolbarHarnessProps,
  model: Schema.Struct({ width: BatchWidth }),
  message: ToolbarHarnessMessage,
  events: ToolbarHarnessEvents
}).make({
  init: ($) => ({ width: $.props.initialWidth }),
  update: {
    RequestedWidth: ($, { width }) =>
      $.evolve({ width }).emit(ToolbarHarnessEvents.RequestedWidth({ width }))
  },
  view: (h, model) =>
    BatchToolbar(h, {
      review: h.props.review,
      width: model.width,
      disabled: h.props.disabled,
      labels: h.props.labels,
      progressLabel: h.props.progressLabel,
      formatWidth: (width) => String(width) + " px",
      onEmit: {
        RequestedWidth: ({ width }) =>
          ToolbarHarnessMessage.RequestedWidth({ width })
      }
    })
})

interface ToolbarPropsOptions {
  readonly initialWidth?: BatchWidth | undefined
  readonly disabled?: boolean | undefined
  readonly labels?: BatchToolbarLabels | undefined
  readonly progressLabel?: string | undefined
}

const toolbarProps = (
  review: BatchReview,
  options: ToolbarPropsOptions = {}
) => {
  const initialWidth: BatchWidth = options.initialWidth ?? "all"
  return {
    review,
    initialWidth,
    disabled: options.disabled ?? false,
    labels: options.labels ?? toolbarLabels,
    progressLabel:
      options.progressLabel ?? "2 / 4 reviewed, 1 change"
  }
}

const FrameGridHarnessEvents = UiSchema.TaggedEnum({
  SelectedFrame: { frameId: Schema.String }
})

const FrameGridHarnessMessage = UiSchema.TaggedEnum({
  SelectedFrame: { frameId: Schema.String }
})

const FrameGridHarnessProps = Schema.Struct({
  frames: Schema.Array(Frame),
  initialSelectedId: Schema.optional(Schema.String),
  wide: Schema.Boolean,
  selectionDisabled: Schema.Boolean,
  labels: FrameGridLabels
})

const FrameGridHarness = Html.component({
  name: "FrameGridHarness",
  props: FrameGridHarnessProps,
  model: Schema.Struct({ selectedId: Schema.NullOr(Schema.String) }),
  message: FrameGridHarnessMessage,
  events: FrameGridHarnessEvents
}).make({
  init: ($) => ({ selectedId: $.props.initialSelectedId ?? null }),
  update: {
    SelectedFrame: ($, { frameId }) =>
      $.evolve({ selectedId: frameId }).emit(
        FrameGridHarnessEvents.SelectedFrame({ frameId })
      )
  },
  view: (h, model) =>
    FrameGrid(h, {
      frames: h.props.frames,
      ...(model.selectedId === null ? {} : { selectedId: model.selectedId }),
      wide: h.props.wide,
      selectionDisabled: h.props.selectionDisabled,
      labels: h.props.labels,
      formatWidth: (width) => String(width) + " px",
      formatFrameLabel: (page, width) =>
        page + ", " + String(width) + " px",
      formatSelectLabel: (page, width) =>
        "Select " + page + ", " + String(width) + " px",
      onEmit: {
        SelectedFrame: ({ frameId }) =>
          FrameGridHarnessMessage.SelectedFrame({ frameId })
      }
    })
})

interface GridPropsOptions {
  readonly selectedId?: string | undefined
  readonly wide?: boolean | undefined
  readonly selectionDisabled?: boolean | undefined
  readonly labels?: FrameGridLabels | undefined
}

const gridProps = (
  frames: ReadonlyArray<Frame>,
  options: GridPropsOptions = {}
) => ({
  frames: [...frames],
  ...(options.selectedId === undefined
    ? {}
    : { initialSelectedId: options.selectedId }),
  wide: options.wide ?? false,
  selectionDisabled: options.selectionDisabled ?? false,
  labels: options.labels ?? gridLabels
})

describe("BatchProgress", () => {
  it.effect("draws the reviewed share with the caller's label", () =>
    Effect.gen(function*() {
      const review = makeReview(
        makeFrame("f1", "Home", 390, { verdict: "ok" }),
        makeFrame("f2", "Checkout", 390, { verdict: "change" }),
        makeFrame("f3", "About", 390),
        makeFrame("f4", "Contact", 390)
      )
      const scene = yield* HtmlScene.make(BatchProgressHarness, {
        review,
        label: "2 / 4 reviewed, 1 change"
      })

      scene
        .expect(
          HtmlLocator.role("progressbar", {
            name: "2 / 4 reviewed, 1 change"
          })
        )
        .toHaveAttribute("aria-valuenow", "50")
        .expect(Locator.attr("data-slot", "progress-label"))
        .toHaveText("2 / 4 reviewed, 1 change")
        .expect(Locator.attr("data-slot", "progress-indicator"))
        .toHaveStyle({ width: "50%" })

      const completeReview = makeReview(
        makeFrame("a", "Home", 390, { verdict: "ok" }),
        makeFrame("b", "About", 390, { verdict: "change" })
      )
      const completeScene = yield* HtmlScene.make(BatchProgressHarness, {
        review: completeReview,
        label: "2 / 2 reviewed, 1 change"
      })

      completeScene
        .expect(
          HtmlLocator.role("progressbar", {
            name: "2 / 2 reviewed, 1 change"
          })
        )
        .toHaveAttribute("aria-valuenow", "100")
        .expect(Locator.attr("data-slot", "progress"))
        .toHaveAttribute("data-complete", "")
        .expect(Locator.attr("data-slot", "progress-indicator"))
        .toHaveStyle({ width: "100%" })
    }))

  it.effect("forwards messages from rich label content", () =>
    Effect.gen(function*() {
      const review = makeReview(makeFrame("f1", "Home", 390))
      const play = yield* HtmlPlay.make(RichLabelHarness, { review })

      yield* play.expect(
        Locator.attr("data-slot", "progress-label")
      ).toHaveText("Open progress details")
      yield* play.click(
        HtmlLocator.role("button", { name: "Open progress details" })
      )
      expect(play.root.emitted).toStrictEqual([
        RichLabelEvents.LabelPressed()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})

describe("Verdict", () => {
  it.effect("shows the secondary badge for ok and change and nothing without a verdict", () =>
    Effect.gen(function*() {
      const okFrame = makeFrame("a", "Home", 390, { verdict: "ok" })
      const changeFrame = makeFrame("b", "About", 390, {
        verdict: "change"
      })
      const openFrame = makeFrame("c", "Contact", 390)

      const okScene = yield* HtmlScene.make(VerdictHarness, {
        frame: okFrame,
        labels: verdictLabels
      })
      okScene
        .expect(Locator.attr("data-slot", "badge"))
        .toHaveText(verdictLabels.ok)
        .expect(Locator.attr("data-slot", "badge"))
        .toHaveAttribute("data-variant", "secondary")

      const changeScene = yield* HtmlScene.make(VerdictHarness, {
        frame: changeFrame,
        labels: verdictLabels
      })
      changeScene
        .expect(Locator.attr("data-slot", "badge"))
        .toHaveText(verdictLabels.needsChange)

      const openScene = yield* HtmlScene.make(VerdictHarness, {
        frame: openFrame,
        labels: verdictLabels
      })
      openScene.expect(Locator.attr("data-slot", "badge")).toHaveCount(0)
    }))
})

describe("BatchToolbar", () => {
  it.effect("lists all widths, emits width requests and keeps the pressed width controlled", () =>
    Effect.gen(function*() {
      const review = makeReview(
        makeFrame("f1", "Home", 1280, { verdict: "ok" }),
        makeFrame("f2", "Checkout", 390),
        makeFrame("f3", "About", 1280),
        makeFrame("f4", "Contact", 390, { verdict: "change" })
      )
      const play = yield* HtmlPlay.make(
        ToolbarHarness,
        toolbarProps(review, { initialWidth: 390 })
      )
      const group = HtmlLocator.role("group", {
        name: toolbarLabels.width
      })
      const allButton = HtmlLocator.role("button", {
        name: toolbarLabels.all
      })
      const narrowButton = HtmlLocator.role("button", { name: "390 px" })
      const wideButton = HtmlLocator.role("button", { name: "1280 px" })

      yield* play.expect(group).toExist()
      yield* play
        .expect(
          Locator.inside(
            group,
            Locator.attr("data-slot", "toggle-group-item")
          )
        )
        .toHaveCount(3)
      yield* play
        .expect(allButton)
        .toHaveAttribute("aria-pressed", "false")
      yield* play
        .expect(narrowButton)
        .toHaveAttribute("aria-pressed", "true")
      yield* play
        .expect(wideButton)
        .toHaveAttribute("aria-pressed", "false")
      yield* play
        .expect(
          HtmlLocator.role("progressbar", {
            name: "2 / 4 reviewed, 1 change"
          })
        )
        .toHaveAttribute("aria-valuenow", "50")

      const text = play.root.text()
      const allAt = text.indexOf(toolbarLabels.all)
      const narrowAt = text.indexOf("390 px")
      const wideAt = text.indexOf("1280 px")
      expect(allAt).toBeGreaterThanOrEqual(0)
      expect(narrowAt).toBeGreaterThan(allAt)
      expect(wideAt).toBeGreaterThan(narrowAt)
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(wideButton)
      yield* play
        .expect(wideButton)
        .toHaveAttribute("aria-pressed", "true")
      yield* play
        .expect(narrowButton)
        .toHaveAttribute("aria-pressed", "false")
      expect(play.root.emitted).toStrictEqual([
        ToolbarHarnessEvents.RequestedWidth({ width: 1280 })
      ])

      yield* play.click(wideButton)
      yield* play
        .expect(wideButton)
        .toHaveAttribute("aria-pressed", "true")
      expect(play.root.emitted).toHaveLength(1)

      yield* play.click(allButton)
      yield* play
        .expect(allButton)
        .toHaveAttribute("aria-pressed", "true")
      expect(play.root.emitted).toStrictEqual([
        ToolbarHarnessEvents.RequestedWidth({ width: 1280 }),
        ToolbarHarnessEvents.RequestedWidth({ width: "all" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("ignores presses while disabled", () =>
    Effect.gen(function*() {
      const review = makeReview(
        makeFrame("f1", "Home", 390),
        makeFrame("f2", "About", 1280)
      )
      const play = yield* HtmlPlay.make(
        ToolbarHarness,
        toolbarProps(review, {
          initialWidth: "all",
          disabled: true,
          progressLabel: "0 / 2 reviewed, 0 changes"
        })
      )
      const group = HtmlLocator.role("group", {
        name: toolbarLabels.width
      })
      const allButton = HtmlLocator.role("button", {
        name: toolbarLabels.all
      })

      yield* play.expect(group).toHaveAttribute("data-disabled")
      yield* play.expect(allButton).toBeDisabled()
      yield* play.fire(allButton, "click", {})
      yield* play
        .expect(allButton)
        .toHaveAttribute("aria-pressed", "true")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("updates its labels and progress label with props", () =>
    Effect.gen(function*() {
      const review = makeReview(makeFrame("f1", "Home", 390))
      const play = yield* HtmlPlay.make(
        ToolbarHarness,
        toolbarProps(review, {
          initialWidth: 390,
          progressLabel: "0 / 1 reviewed, 0 changes"
        })
      )
      const nextLabels: BatchToolbarLabels = {
        width: "Képszélesség",
        all: "Mind"
      }
      play.root.setProps(
        toolbarProps(review, {
          initialWidth: 390,
          labels: nextLabels,
          progressLabel: "1 / 1 reviewed, 0 changes"
        })
      )
      yield* play.expect(
        HtmlLocator.role("group", { name: nextLabels.width })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: nextLabels.all })
      ).toExist()
      yield* play
        .expect(
          HtmlLocator.role("progressbar", {
            name: "1 / 1 reviewed, 0 changes"
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: toolbarLabels.all })
        )
        .toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})

describe("FrameGrid", () => {
  it.effect("shows the empty state without frames", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        FrameGridHarness,
        gridProps([])
      )

      yield* play
        .expect(Locator.attr("data-slot", "empty"))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "empty-title"))
        .toHaveText(gridLabels.empty)
      yield* play
        .expect(Locator.attr("data-batch-list"))
        .toHaveCount(0)
      yield* play
        .expect(Locator.attr("data-slot", "card"))
        .toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the frame cards, selects frames and keeps the active card in sync", () =>
    Effect.gen(function*() {
      const home = makeFrame("f-home", "Home", 390, { verdict: "ok" })
      const checkout = makeFrame("f-checkout", "Checkout", 1280, {
        verdict: "change"
      })
      const about = makeFrame("f-about", "About", 390)
      const frames = [home, checkout, about]
      const play = yield* HtmlPlay.make(
        FrameGridHarness,
        gridProps(frames, { selectedId: "f-checkout", wide: true })
      )
      const list = Locator.attr("data-batch-list")
      const selectHome = HtmlLocator.role("button", {
        name: "Select Home, 390 px"
      })
      const selectCheckout = HtmlLocator.role("button", {
        name: "Select Checkout, 1280 px"
      })
      const selectAbout = HtmlLocator.role("button", {
        name: "Select About, 390 px"
      })

      yield* play.expect(list).toExist()
      yield* play
        .expect(
          Locator.className("review-desk-batch-parts-list-wide")
        )
        .toExist()
      yield* play
        .expect(
          Locator.className("review-desk-batch-parts-list-narrow")
        )
        .toHaveCount(0)
      yield* play
        .expect(
          Locator.inside(list, Locator.attr("data-slot", "scroll-area"))
        )
        .toExist()
      yield* play
        .expect(Locator.inside(list, Locator.attr("data-slot", "card")))
        .toHaveCount(3)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "card"),
            Locator.attr("data-size", "sm")
          )
        )
        .toHaveCount(3)
      yield* play
        .expect(
          Locator.className("review-desk-batch-parts-frame-selected")
        )
        .toHaveCount(1)
      yield* play
        .expect(
          Locator.className("review-desk-batch-parts-frame-selectable")
        )
        .toHaveCount(3)
      yield* play
        .expect(
          Locator.inside(
            Locator.className("review-desk-batch-parts-frame-selected"),
            Locator.and(
              Locator.attr("data-slot", "card-title"),
              Locator.text("Checkout")
            )
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "card-description"),
            Locator.text("390 px")
          )
        )
        .toHaveCount(2)
      yield* play
        .expect(Locator.attr("alt", "Home, 390 px"))
        .toExist()
      yield* play
        .expect(Locator.attr("src", "/media/f-home.png"))
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(gridLabels.active)
          )
        )
        .toHaveCount(1)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(verdictLabels.ok)
          )
        )
        .toHaveCount(1)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(verdictLabels.needsChange)
          )
        )
        .toHaveCount(1)
      yield* play
        .expect(selectCheckout)
        .toHaveAttribute("aria-current", "true")
      yield* play
        .expect(selectCheckout)
        .toHaveAttribute("data-variant", "default")
      yield* play
        .expect(selectHome)
        .toHaveAttribute("data-variant", "outline")
      yield* play.expect(selectHome).toHaveAttribute("aria-current", false)
      yield* play
        .expect(selectHome)
        .toHaveAttribute("data-slot", "button")
      yield* play.expect(selectHome).toHaveText(gridLabels.select)
      expect(play.root.emitted).toStrictEqual([])

      const homeTitle = Locator.and(
        Locator.attr("data-slot", "card-title"),
        Locator.text("Home")
      )
      yield* play.click(homeTitle)
      yield* play
        .expect(selectHome)
        .toHaveAttribute("aria-current", "true")
      yield* play
        .expect(selectHome)
        .toHaveAttribute("data-variant", "default")
      yield* play
        .expect(selectCheckout)
        .toHaveAttribute("data-variant", "outline")
      yield* play.expect(selectCheckout).toHaveAttribute("aria-current", false)
      expect(play.root.emitted).toStrictEqual([
        FrameGridHarnessEvents.SelectedFrame({ frameId: "f-home" })
      ])

      yield* play.click(selectAbout)
      yield* play
        .expect(selectAbout)
        .toHaveAttribute("aria-current", "true")
      yield* play
        .expect(selectAbout)
        .toHaveAttribute("data-variant", "default")
      expect(play.root.emitted).toStrictEqual([
        FrameGridHarnessEvents.SelectedFrame({ frameId: "f-home" }),
        FrameGridHarnessEvents.SelectedFrame({ frameId: "f-about" })
      ])

      const nextLabels: FrameGridLabels = {
        empty: "Nincs megjeleníthető kép",
        active: "Aktív",
        select: "Kiválasztás",
        verdict: { ok: "Rendben", needsChange: "Változtatás kell" }
      }
      play.root.setProps(
        gridProps(frames, { wide: true, labels: nextLabels })
      )
      yield* play.expect(selectAbout).toHaveText(nextLabels.select)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(nextLabels.active)
          )
        )
        .toHaveCount(1)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(nextLabels.verdict.ok)
          )
        )
        .toHaveCount(1)

      const narrowPlay = yield* HtmlPlay.make(
        FrameGridHarness,
        gridProps(frames, { wide: false })
      )
      yield* narrowPlay
        .expect(
          Locator.className("review-desk-batch-parts-list-narrow")
        )
        .toExist()
      yield* narrowPlay
        .expect(
          Locator.className("review-desk-batch-parts-list-wide")
        )
        .toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the selected frame selectable and ignores disabled unselected selects", () =>
    Effect.gen(function*() {
      const home = makeFrame("f-home", "Home", 390)
      const checkout = makeFrame("f-checkout", "Checkout", 1280)
      const frames = [home, checkout]
      const play = yield* HtmlPlay.make(
        FrameGridHarness,
        gridProps(frames, {
          selectedId: "f-home",
          selectionDisabled: true
        })
      )
      const selectHome = HtmlLocator.role("button", {
        name: "Select Home, 390 px"
      })
      const selectCheckout = HtmlLocator.role("button", {
        name: "Select Checkout, 1280 px"
      })

      yield* play
        .expect(selectCheckout)
        .toHaveAttribute("aria-disabled", "true")
      yield* play
        .expect(selectCheckout)
        .toHaveAttribute("data-disabled")
      yield* play.expect(selectHome).toBeEnabled()
      yield* play
        .expect(
          Locator.className("review-desk-batch-parts-frame-selectable")
        )
        .toHaveCount(0)
      yield* play.fire(selectCheckout, "click", {})
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(selectHome)
      yield* play
        .expect(selectHome)
        .toHaveAttribute("aria-current", "true")
      expect(play.root.emitted).toStrictEqual([
        FrameGridHarnessEvents.SelectedFrame({ frameId: "f-home" })
      ])

      yield* play.click(
        Locator.and(
          Locator.attr("data-slot", "card-title"),
          Locator.text("Checkout")
        )
      )
      yield* play
        .expect(selectCheckout)
        .toHaveAttribute("aria-current", "true")
      yield* play.expect(selectCheckout).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([
        FrameGridHarnessEvents.SelectedFrame({ frameId: "f-home" }),
        FrameGridHarnessEvents.SelectedFrame({ frameId: "f-checkout" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})

describe("Event schemas", () => {
  it("builds the typed width and selection events", () => {
    expect(
      BatchToolbarEvents.RequestedWidth({ width: 390 })
    ).toMatchObject({ _tag: "RequestedWidth", width: 390 })
    expect(
      BatchToolbarEvents.RequestedWidth({ width: "all" })
    ).toMatchObject({ _tag: "RequestedWidth", width: "all" })
    expect(
      FrameGridEvents.SelectedFrame({ frameId: "f-home" })
    ).toMatchObject({ _tag: "SelectedFrame", frameId: "f-home" })
  })
})
