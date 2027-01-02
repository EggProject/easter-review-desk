import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import {
  DecidedFrames,
  DecidedFramesEvents,
  DecidedFramesLabels
} from "../src/decided-frames.ts"

const labels: DecidedFramesLabels = {
  returnToEditor: "Back to the editor",
  close: "Close",
  noneReviewed: "No images reviewed yet.",
  verdict: {
    ok: "OK",
    needsChange: "Change needed"
  }
}

const formatReviewed = (count: number) =>
  "Reviewed images (" + String(count) + ")"
const formatWidth = (width: number) => String(width) + " px"
const formatFrameLabel = (page: string, width: number) =>
  page + ", " + String(width) + " px"
const formatZoomLabel = (label: string) => "Enlarge " + label
const formatReturnLabel = (page: string, width: number) =>
  "Return " + page + ", " + String(width) + " px"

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

const home = makeFrame("f-home", "Home", 390, {
  verdict: "ok",
  note: "Tighten spacing"
})
const checkout = makeFrame("f-checkout", "Checkout", 1280, {
  verdict: "change"
})
const openAbout = makeFrame("f-open", "About", 800)
const landing = makeFrame("f-landing", "Landing", 390, {
  verdict: "change",
  note: "Fix copy"
})
const review = makeReview(home, checkout, openAbout, landing)

const HarnessMessage = UiSchema.TaggedEnum({
  SelectedFrame: { frame: Frame }
})

const HarnessEvents = UiSchema.TaggedEnum({
  SelectedFrame: { frame: Frame }
})

const HarnessProps = Schema.Struct({
  review: Batch,
  initialSelectedId: Schema.optional(Schema.String),
  selectionDisabled: Schema.Boolean,
  labels: DecidedFramesLabels
})

const Harness = Html.component({
  name: "DecidedFramesHarness",
  props: HarnessProps,
  model: Schema.Struct({ selectedId: Schema.NullOr(Schema.String) }),
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: ($) => ({ selectedId: $.props.initialSelectedId ?? null }),
  update: {
    SelectedFrame: ($, { frame }) =>
      $.evolve({ selectedId: frame.id }).emit(
        HarnessEvents.SelectedFrame({ frame })
      )
  },
  view: (h, model) =>
    DecidedFrames(h, {
      review: h.props.review,
      ...(model.selectedId === null ? {} : { selectedId: model.selectedId }),
      selectionDisabled: h.props.selectionDisabled,
      labels: h.props.labels,
      formatReviewed,
      formatWidth,
      formatFrameLabel,
      formatZoomLabel,
      formatReturnLabel,
      onEmit: {
        SelectedFrame: ({ frame }) => HarnessMessage.SelectedFrame({ frame })
      }
    })
})

interface DecidedPropsOptions {
  readonly selectedId?: string | undefined
  readonly selectionDisabled?: boolean | undefined
  readonly labels?: DecidedFramesLabels | undefined
}

const decidedProps = (
  batch: BatchReview,
  options: DecidedPropsOptions = {}
) => ({
  review: batch,
  ...(options.selectedId === undefined
    ? {}
    : { initialSelectedId: options.selectedId }),
  selectionDisabled: options.selectionDisabled ?? false,
  labels: options.labels ?? labels
})

describe("DecidedFrames", () => {
  it.effect("shows the counted heading and the empty description without decided frames", () =>
    Effect.gen(function*() {
      const secondOpen = makeFrame("f-open-2", "Pricing", 800)
      const emptyReview = makeReview(openAbout, secondOpen)
      const heading = formatReviewed(0)
      const play = yield* HtmlPlay.make(
        Harness,
        decidedProps(emptyReview)
      )

      yield* play
        .expect(HtmlLocator.role("region", { name: heading }))
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", { name: heading, level: 2 })
        )
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "empty"))
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "empty"),
            Locator.className("review-desk-decided-frames-empty")
          )
        )
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "empty-description"))
        .toHaveText(labels.noneReviewed)
      yield* play
        .expect(Locator.attr("data-slot", "item-group"))
        .toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("lists only decided frames with badges, notes, selection and return requests", () =>
    Effect.gen(function*() {
      const heading = formatReviewed(3)
      const play = yield* HtmlPlay.make(
        Harness,
        decidedProps(review, { selectedId: "f-checkout" })
      )
      const list = Locator.and(
        Locator.attr("data-slot", "item-group"),
        Locator.attr("role", "list")
      )
      const items = Locator.inside(list, Locator.attr("role", "listitem"))
      const mutedItems = Locator.and(
        items,
        Locator.attr("data-variant", "muted")
      )
      const returnHome = HtmlLocator.role("button", {
        name: formatReturnLabel("Home", 390)
      })
      const returnCheckout = HtmlLocator.role("button", {
        name: formatReturnLabel("Checkout", 1280)
      })

      yield* play
        .expect(HtmlLocator.role("region", { name: heading }))
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", { name: heading, level: 2 })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("list", { name: heading })
        )
        .toExist()
      yield* play.expect(items).toHaveCount(3)
      yield* play
        .expect(
          Locator.inside(list, Locator.attr("data-slot", "item"))
        )
        .toHaveCount(3)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "item"),
            Locator.attr("data-size", "sm")
          )
        )
        .toHaveCount(3)
      yield* play
        .expect(
          Locator.className("review-desk-decided-frames-item")
        )
        .toHaveCount(3)
      yield* play
        .expect(
          Locator.className("review-desk-decided-frames-content")
        )
        .toHaveCount(3)
      yield* play.expect(mutedItems).toHaveCount(1)
      yield* play
        .expect(
          Locator.and(
            items,
            Locator.attr("data-variant", "outline")
          )
        )
        .toHaveCount(2)
      yield* play
        .expect(
          Locator.inside(
            mutedItems,
            Locator.and(
              Locator.attr("data-slot", "item-title"),
              Locator.text("Checkout · 1280 px")
            )
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "item-title"),
            Locator.text("Home · 390 px")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "item-title"),
            Locator.text("Landing · 390 px")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "item-title"),
            Locator.text("About · 800 px")
          )
        )
        .toHaveCount(0)
      yield* play
        .expect(
          Locator.and(
            Locator.className("review-desk-decided-frames-note"),
            Locator.text("Tighten spacing")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.className("review-desk-decided-frames-note"),
            Locator.text("Fix copy")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.className("review-desk-decided-frames-note")
        )
        .toHaveCount(2)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(labels.verdict.ok)
          )
        )
        .toHaveCount(1)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(labels.verdict.needsChange)
          )
        )
        .toHaveCount(2)
      yield* play
        .expect(returnHome)
        .toHaveText(labels.returnToEditor)
      yield* play
        .expect(returnHome)
        .toHaveAttribute("data-slot", "button")
      yield* play
        .expect(returnHome)
        .toHaveAttribute("data-variant", "outline")
      yield* play
        .expect(returnHome)
        .toHaveAttribute("aria-current", false)
      yield* play
        .expect(returnCheckout)
        .toHaveAttribute("aria-current", "true")
      yield* play
        .expect(
          Locator.className("review-desk-decided-frames-return")
        )
        .toHaveCount(3)
      const zoomHome = HtmlLocator.role("button", {
        name: formatZoomLabel(formatFrameLabel("Home", 390))
      })
      yield* play.expect(zoomHome).toExist()
      yield* play
        .expect(
          Locator.inside(zoomHome, Locator.tag("img"))
        )
        .toHaveCount(1)
      yield* play
        .expect(
          Locator.and(
            Locator.inside(zoomHome, Locator.tag("img")),
            Locator.attr("src", "/media/f-home.png")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.inside(zoomHome, Locator.tag("img")),
            Locator.attr("alt", "")
          )
        )
        .toExist()
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(returnHome)
      yield* play
        .expect(returnHome)
        .toHaveAttribute("aria-current", "true")
      yield* play
        .expect(returnCheckout)
        .toHaveAttribute("aria-current", false)
      yield* play
        .expect(
          Locator.inside(
            mutedItems,
            Locator.and(
              Locator.attr("data-slot", "item-title"),
              Locator.text("Home · 390 px")
            )
          )
        )
        .toExist()
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.SelectedFrame({ frame: home })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("zooms a frame in a dialog with its title, image and close control", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        decidedProps(review)
      )
      const homeLabel = formatFrameLabel("Home", 390)
      const checkoutLabel = formatFrameLabel("Checkout", 1280)
      const zoomHome = HtmlLocator.role("button", {
        name: formatZoomLabel(homeLabel)
      })
      const zoomCheckout = HtmlLocator.role("button", {
        name: formatZoomLabel(checkoutLabel)
      })
      const homeDialog = HtmlLocator.role("dialog", { name: homeLabel })
      const checkoutDialog = HtmlLocator.role("dialog", {
        name: checkoutLabel
      })
      const closeButton = HtmlLocator.role("button", {
        name: labels.close
      })

      yield* play.expect(homeDialog).toBeAbsent()
      yield* play.click(zoomHome)
      yield* play.expect(homeDialog).toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", { name: homeLabel, level: 2 })
        )
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-overlay"))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-content"))
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "dialog-overlay"),
            Locator.attr("data-dialog-backdrop")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            homeDialog,
            Locator.attr("data-slot", "dialog-header")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            homeDialog,
            Locator.attr("data-slot", "dialog-title")
          )
        )
        .toHaveText(homeLabel)
      yield* play
        .expect(
          Locator.inside(
            homeDialog,
            Locator.className("review-desk-decided-frames-dialog-scroll")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            homeDialog,
            Locator.attr("data-slot", "scroll-area")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            homeDialog,
            Locator.className("review-desk-decided-frames-dialog-body")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            homeDialog,
            Locator.className("review-desk-decided-frames-dialog-image")
          )
        )
        .toHaveAttributes({
          src: "/media/f-home.png",
          alt: homeLabel,
          style: "max-width: 390px"
        })
      yield* play.expect(closeButton).toExist()
      yield* play.expect(closeButton).toHaveText(labels.close)
      yield* play
        .expect(closeButton)
        .toHaveAttribute("data-slot", "dialog-close")
      yield* play
        .expect(closeButton)
        .toHaveAttribute("data-variant", "outline")
      yield* play.expect(closeButton).toHaveAttribute("type", "button")

      yield* play.click(closeButton)
      yield* play.expect(homeDialog).toBeAbsent()
      yield* play.expect(zoomHome).toExist()

      yield* play.click(zoomHome)
      yield* play.expect(homeDialog).toExist()
      yield* play.click(Locator.attr("data-dialog-backdrop"))
      yield* play.expect(homeDialog).toBeAbsent()

      yield* play.click(zoomCheckout)
      yield* play.expect(checkoutDialog).toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: checkoutLabel,
            level: 2
          })
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            checkoutDialog,
            Locator.className("review-desk-decided-frames-dialog-image")
          )
        )
        .toHaveAttributes({
          src: "/media/f-checkout.png",
          alt: checkoutLabel,
          style: "max-width: 1280px"
        })
      yield* play.click(closeButton)
      yield* play.expect(checkoutDialog).toBeAbsent()
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("disables the return buttons while selection is disabled but still zooms", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        decidedProps(review, {
          selectedId: "f-home",
          selectionDisabled: true
        })
      )
      const returnHome = HtmlLocator.role("button", {
        name: formatReturnLabel("Home", 390)
      })
      const returnCheckout = HtmlLocator.role("button", {
        name: formatReturnLabel("Checkout", 1280)
      })
      const zoomHome = HtmlLocator.role("button", {
        name: formatZoomLabel(formatFrameLabel("Home", 390))
      })
      const homeDialog = HtmlLocator.role("dialog", {
        name: formatFrameLabel("Home", 390)
      })

      yield* play
        .expect(returnHome)
        .toHaveAttribute("aria-disabled", "true")
      yield* play
        .expect(returnHome)
        .toHaveAttribute("data-disabled")
      yield* play
        .expect(returnHome)
        .toHaveAttribute("disabled", false)
      yield* play
        .expect(returnCheckout)
        .toHaveAttribute("aria-disabled", "true")
      yield* play
        .expect(returnHome)
        .toHaveAttribute("aria-current", "true")
      yield* play.fire(returnHome, "click", {})
      yield* play.expectIgnored()
      yield* play.fire(returnCheckout, "click", {})
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(zoomHome)
      yield* play.expect(homeDialog).toExist()
      yield* play.click(
        HtmlLocator.role("button", { name: labels.close })
      )
      yield* play.expect(homeDialog).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})

describe("Event schemas", () => {
  it("builds the typed frame selection event", () => {
    expect(
      DecidedFramesEvents.SelectedFrame({ frame: home })
    ).toMatchObject({
      _tag: "SelectedFrame",
      frame: { id: "f-home", page: "Home" }
    })
  })
})
