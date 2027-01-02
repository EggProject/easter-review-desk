import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Frame, Shot } from "@easter-review-desk/domain-schemas/media"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import {
  BatchResult,
  BatchResultEvents,
  BatchResultLabels
} from "../src/batch-result.ts"

const labels: BatchResultLabels = {
  restOk: "Approve remaining images",
  finish: "Finish review",
  decided: {
    returnToEditor: "Back to the editor",
    close: "Close",
    noneReviewed: "No images reviewed yet.",
    verdict: {
      ok: "OK",
      needsChange: "Change needed"
    }
  }
}

const hungarianLabels: BatchResultLabels = {
  restOk: "A maradék képek jóváhagyása",
  finish: "Ellenőrzés befejezése",
  decided: {
    returnToEditor: "Vissza a szerkesztőbe",
    close: "Bezárás",
    noneReviewed: "Még nincs ellenőrzött kép.",
    verdict: {
      ok: "Rendben",
      needsChange: "Változtatás kell"
    }
  }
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

const makeReview = (
  frames: ReadonlyArray<Frame>
): BatchReview => {
  const first = frames[0]
  if (first === undefined) {
    throw new Error("The batch review needs a frame")
  }
  const allFrames: [Frame, ...Frame[]] = [first]
  for (const frame of frames.slice(1)) {
    allFrames.push(frame)
  }
  return {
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
    frames: allFrames
  }
}

const home = makeFrame("f-home", "Home", 390, { verdict: "ok" })
const checkout = makeFrame("f-checkout", "Checkout", 1280, {
  verdict: "change",
  note: "Fix copy"
})
const about = makeFrame("f-about", "About", 800)
const contact = makeFrame("f-contact", "Contact", 390)
const mixedReview = makeReview([home, checkout, about, contact])
const decidedReview = makeReview([home, checkout])
const openReview = makeReview([about, contact])

const formattedRemaining = (open: number): string =>
  String(open) + (open === 1 ? " image awaiting review" : " images awaiting review")

const formatReviewed = (count: number): string =>
  "Reviewed images (" + String(count) + ")"

const formatWidth = (width: number): string => String(width) + " px"

const formatFrameLabel = (page: string, width: number): string =>
  page + ", " + String(width) + " px"

const formatZoomLabel = (label: string): string => "Enlarge " + label

const formatReturnLabel = (page: string, width: number): string =>
  "Return " + page + ", " + String(width) + " px"

const HarnessProps = Schema.Struct({
  review: Batch,
  labels: BatchResultLabels,
  progressLabel: Schema.String,
  selectionDisabled: Schema.Boolean,
  blocked: Schema.optional(Schema.Boolean),
  busy: Schema.optional(Schema.Boolean),
  initialSelectedId: Schema.optional(Schema.String),
  asFunction: Schema.optional(Schema.Boolean)
})

const HarnessModel = Schema.Struct({
  selectedId: Schema.NullOr(Schema.String)
})

const emitHandlers: View.Child.EmitHandlers<
  BatchResultEvents,
  BatchResultEvents
> = {
  RequestedAcceptRemaining: () =>
    BatchResultEvents.RequestedAcceptRemaining(),
  RequestedFinish: () => BatchResultEvents.RequestedFinish(),
  SelectedFrame: ({ frame }) => BatchResultEvents.SelectedFrame({ frame })
}

const emitEvent = (event: BatchResultEvents): BatchResultEvents => event

const harnessOnEmit = (
  asFunction: boolean | undefined
): View.Child.Options<
  unknown,
  BatchResultEvents,
  BatchResultEvents
>["onEmit"] => (asFunction === true ? emitEvent : emitHandlers)

const Harness = Html.component({
  name: "BatchResultHarness",
  props: HarnessProps,
  model: HarnessModel,
  message: BatchResultEvents,
  events: BatchResultEvents
}).make({
  init: ($) => ({ selectedId: $.props.initialSelectedId ?? null }),
  update: ($, message) => {
    if (message._tag === "SelectedFrame") {
      return $.evolve({ selectedId: message.frame.id }).emit(message)
    }
    return $.emit(message)
  },
  view: (h, model) =>
    BatchResult(h, {
      review: h.props.review,
      ...(model.selectedId === null
        ? {}
        : { selectedId: model.selectedId }),
      selectionDisabled: h.props.selectionDisabled,
      ...(h.props.blocked === undefined
        ? {}
        : { blocked: h.props.blocked }),
      ...(h.props.busy === undefined ? {} : { busy: h.props.busy }),
      progressLabel: h.props.progressLabel,
      labels: h.props.labels,
      formatRemaining: formattedRemaining,
      formatReviewed,
      formatWidth,
      formatFrameLabel,
      formatZoomLabel,
      formatReturnLabel,
      onEmit: harnessOnEmit(h.props.asFunction)
    })
})

interface ResultInput {
  readonly labels?: BatchResultLabels | undefined
  readonly progressLabel?: string | undefined
  readonly selectionDisabled?: boolean | undefined
  readonly blocked?: boolean | undefined
  readonly busy?: boolean | undefined
  readonly initialSelectedId?: string | undefined
  readonly asFunction?: boolean | undefined
}

const resultProps = (
  review: BatchReview,
  input: ResultInput = {}
) => ({
  review,
  labels: input.labels ?? labels,
  progressLabel: input.progressLabel ?? "2 / 4 reviewed, 1 change",
  selectionDisabled: input.selectionDisabled ?? false,
  ...(input.blocked === undefined ? {} : { blocked: input.blocked }),
  ...(input.busy === undefined ? {} : { busy: input.busy }),
  ...(input.initialSelectedId === undefined
    ? {}
    : { initialSelectedId: input.initialSelectedId }),
  ...(input.asFunction === undefined
    ? {}
    : { asFunction: input.asFunction })
})

const root = Locator.className("review-desk-batch-result")
const restOkButton = (name = labels.restOk) =>
  HtmlLocator.role("button", { name })
const finishButton = (name = labels.finish) =>
  HtmlLocator.role("button", { name })
const remainingText = Locator.className(
  "review-desk-batch-result-remaining"
)
const decidedSection = (label: string) =>
  HtmlLocator.role("region", { name: label })
const returnButton = (label: string) =>
  HtmlLocator.role("button", { name: label })

describe("BatchResult", () => {
  it.effect("shows the progress, remaining sentence, buttons and decided frames and forwards their events", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        resultProps(mixedReview)
      )
      const progress = HtmlLocator.role("progressbar", {
        name: "2 / 4 reviewed, 1 change"
      })
      const section = decidedSection(formatReviewed(2))
      const returnHome = returnButton(formatReturnLabel("Home", 390))
      const returnCheckout = returnButton(
        formatReturnLabel("Checkout", 1280)
      )

      yield* play.expect(root).toExist()
      yield* play
        .expect(progress)
        .toHaveAttribute("aria-valuenow", "50")
      yield* play.expect(restOkButton()).toBeEnabled()
      yield* play.expect(finishButton()).toBeDisabled()
      yield* play
        .expect(remainingText)
        .toHaveText(formattedRemaining(2))
      yield* play.expect(section).toExist()
      yield* play
        .expect(
          Locator.className("review-desk-decided-frames-section")
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            level: 2,
            name: formatReviewed(2)
          })
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            Locator.attr("data-slot", "item-group"),
            Locator.attr("role", "listitem")
          )
        )
        .toHaveCount(2)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(labels.decided.verdict.ok)
          )
        )
        .toHaveCount(1)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(labels.decided.verdict.needsChange)
          )
        )
        .toHaveCount(1)
      yield* play.expect(Locator.text("Fix copy")).toExist()
      yield* play.expect(returnHome).toHaveText(labels.decided.returnToEditor)
      yield* play.expect(returnCheckout).toExist()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(returnHome)
      const selectedItem = Locator.inside(
        Locator.attr("data-slot", "item-group"),
        Locator.and(
          Locator.attr("data-slot", "item"),
          Locator.attr("data-variant", "muted")
        )
      )
      yield* play.expect(selectedItem).toHaveCount(1)
      yield* play.expect(returnHome).toHaveAttribute("aria-current", "true")
      yield* play.click(restOkButton())
      expect(play.root.emitted).toStrictEqual([
        BatchResultEvents.SelectedFrame({ frame: home }),
        BatchResultEvents.RequestedAcceptRemaining()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("locks both buttons while blocked and disables decided selection while busy", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        resultProps(mixedReview, { blocked: true })
      )
      const returnHome = returnButton(formatReturnLabel("Home", 390))

      yield* play.expect(restOkButton()).toHaveAttribute(
        "aria-disabled",
        "true"
      )
      yield* play.expect(restOkButton()).toHaveAttribute("data-disabled")
      yield* play.expect(finishButton()).toBeDisabled()
      yield* play.fire(restOkButton(), "click", {})
      yield* play.expectIgnored()
      yield* play.expect(returnHome).toBeEnabled()
      yield* play.click(returnHome)
      expect(play.root.emitted).toStrictEqual([
        BatchResultEvents.SelectedFrame({ frame: home })
      ])

      play.root.setProps(
        resultProps(mixedReview, { busy: true, selectionDisabled: false })
      )
      yield* play.expect(restOkButton()).toHaveAttribute(
        "aria-disabled",
        "true"
      )
      yield* play.expect(finishButton()).toBeDisabled()
      yield* play.expect(returnHome).toHaveAttribute(
        "aria-disabled",
        "true"
      )
      yield* play.fire(returnHome, "click", {})
      yield* play.expectIgnored()
      expect(play.root.emitted).toHaveLength(1)

      play.root.setProps(
        resultProps(mixedReview, { selectionDisabled: true })
      )
      yield* play.expect(restOkButton()).toBeEnabled()
      yield* play.expect(returnHome).toHaveAttribute(
        "aria-disabled",
        "true"
      )
      yield* play.click(
        HtmlLocator.role("button", {
          name: formatZoomLabel(formatFrameLabel("Home", 390))
        })
      )
      yield* play
        .expect(
          HtmlLocator.role("dialog", {
            name: formatFrameLabel("Home", 390)
          })
        )
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("finishes when no open frames remain and ignores the disabled remaining button", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        resultProps(decidedReview, {
          progressLabel: "2 / 2 reviewed, 1 change"
        })
      )
      const progress = HtmlLocator.role("progressbar", {
        name: "2 / 2 reviewed, 1 change"
      })

      yield* play.expect(progress).toHaveAttribute("aria-valuenow", "100")
      yield* play
        .expect(restOkButton())
        .toHaveAttribute("aria-disabled", "true")
      yield* play
        .expect(restOkButton())
        .toHaveAttribute("data-disabled")
      yield* play.fire(restOkButton(), "click", {})
      yield* play.expectIgnored()
      yield* play.expect(remainingText).toHaveText(formattedRemaining(0))
      yield* play.expect(finishButton()).toBeEnabled()
      yield* play.click(finishButton())
      expect(play.root.emitted).toStrictEqual([
        BatchResultEvents.RequestedFinish()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the decided frames empty state when no frame is decided", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        resultProps(openReview, {
          progressLabel: "0 / 2 reviewed, 0 changes"
        })
      )

      yield* play
        .expect(decidedSection(formatReviewed(0)))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "empty-description"))
        .toHaveText(labels.decided.noneReviewed)
      yield* play
        .expect(Locator.attr("data-slot", "item-group"))
        .toHaveCount(0)
      yield* play.expect(restOkButton()).toBeEnabled()
      yield* play.expect(finishButton()).toBeDisabled()
      yield* play
        .expect(remainingText)
        .toHaveText(formattedRemaining(2))
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("follows updated labels and supports a single callback handler", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        resultProps(mixedReview, { asFunction: true })
      )
      play.root.setProps(
        resultProps(mixedReview, {
          labels: hungarianLabels,
          progressLabel: "2 / 4 ellenőrizve, 1 változtatás",
          asFunction: true
        })
      )
      const restOk = restOkButton(hungarianLabels.restOk)
      const finish = finishButton(hungarianLabels.finish)
      const returnHome = returnButton(
        formatReturnLabel("Home", 390)
      )

      yield* play
        .expect(
          HtmlLocator.role("progressbar", {
            name: "2 / 4 ellenőrizve, 1 változtatás"
          })
        )
        .toExist()
      yield* play.expect(restOk).toExist()
      yield* play.expect(finish).toExist()
      yield* play
        .expect(returnHome)
        .toHaveText(hungarianLabels.decided.returnToEditor)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(hungarianLabels.decided.verdict.ok)
          )
        )
        .toHaveCount(1)
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(hungarianLabels.decided.verdict.needsChange)
          )
        )
        .toHaveCount(1)
      yield* play.click(restOk)
      yield* play.click(returnHome)
      expect(play.root.emitted).toStrictEqual([
        BatchResultEvents.RequestedAcceptRemaining(),
        BatchResultEvents.SelectedFrame({ frame: home })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})

describe("BatchResult events", () => {
  it("builds the typed action and selection events", () => {
    expect(BatchResultEvents.RequestedAcceptRemaining()).toMatchObject({
      _tag: "RequestedAcceptRemaining"
    })
    expect(BatchResultEvents.RequestedFinish()).toMatchObject({
      _tag: "RequestedFinish"
    })
    expect(BatchResultEvents.SelectedFrame({ frame: home })).toMatchObject({
      _tag: "SelectedFrame",
      frame: { id: "f-home" }
    })
  })
})
