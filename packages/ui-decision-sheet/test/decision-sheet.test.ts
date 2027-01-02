import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { DialogDismissReason } from "effect/ui/kit"
import { Locator, TestHost } from "effect/ui/testing"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import type { Outcome } from "@easter-review-desk/domain-schemas/review"
import type { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import type { ArchivedThumbnailSvg } from "@easter-review-desk/ui-archived-thumbnail/archived-thumbnail"
import {
  DecisionSheet,
  DecisionSheetEvents,
  DecisionSheetProps
} from "../src/decision-sheet.ts"
import type {
  DecisionSheetLabels,
  DecisionSheetText
} from "../src/decision-sheet.ts"

const labels: DecisionSheetLabels = {
  title: "Decision details",
  close: "Close",
  openItem: "Open item",
  outcomes: {
    accepted: "Accepted",
    "accepted-with-changes": "Accepted with changes",
    rejected: "Rejected"
  }
}

const text: DecisionSheetText = {
  label: "Compact layout",
  notes: ["Keep the summary visible", "Second note line"]
}

const shot: Shot = {
  id: "shot-1",
  src: "/media/decision-shot.png",
  width: 800,
  measuredWidth: 800,
  height: 600,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
}

const makeDecision = (
  outcome: Outcome,
  overrides: Partial<Decision> = {}
): Decision => ({
  id: "D-0001",
  reviewId: "review-1",
  reviewTitle: "Payment summary",
  issueKey: "SHOP-101",
  sessionId: "session-134",
  outcome,
  optionLabel: "Compact layout",
  note: "Keep the summary visible",
  at: "2026-01-01T00:00:00.000Z",
  ...overrides
})

const singleDetail = (
  decision: Decision,
  shots: ReadonlyArray<Shot> = [shot]
): typeof DecisionDetail.Type => ({
  decision,
  round: {
    n: 1,
    question: "Is the layout right?",
    kind: "single",
    options: [],
    markers: [],
    sides: [{ id: "a", label: "Result", shots: [...shots] }]
  }
})

const textDetail = (decision: Decision): typeof DecisionDetail.Type => ({
  decision,
  round: {
    n: 1,
    question: "Is the copy right?",
    kind: "text",
    options: [],
    markers: []
  }
})

const HarnessMessage = UiSchema.TaggedEnum({
  OpenedSheet: {},
  RequestedCloseSheet: { reason: DialogDismissReason },
  SettledSheet: { open: Schema.Boolean },
  RequestedOpenReview: {
    reviewId: Schema.String,
    decisionId: Schema.String
  }
})

const HarnessProps = Schema.Struct({
  ...DecisionSheetProps.fields,
  initialOpen: Schema.Boolean
})
type HarnessProps = typeof HarnessProps.Type

const Harness = Html.component({
  name: "DecisionSheetHarness",
  props: HarnessProps,
  model: Schema.Struct({ open: Schema.Boolean }),
  message: HarnessMessage,
  events: DecisionSheetEvents
}).make({
  init: ($) => ({ open: $.props.initialOpen }),
  update: {
    OpenedSheet: ($) => $.evolve({ open: true }),
    RequestedCloseSheet: ($, { reason }) =>
      $.evolve({ open: false }).emit(
        DecisionSheetEvents.RequestedClose({ reason })
      ),
    SettledSheet: ($, { open }) =>
      $.emit(DecisionSheetEvents.Settled({ open })),
    RequestedOpenReview: ($, { reviewId, decisionId }) =>
      $.emit(
        DecisionSheetEvents.RequestedOpenReview({ reviewId, decisionId })
      )
  },
  view: (h, model) =>
    h.div.class("decision-sheet-harness").children(
      h.button
        .attr("type", "button")
        .class("decision-sheet-open")
        .on("click", HarnessMessage.OpenedSheet())
        .children("Open details"),
      DecisionSheet(h, {
        props: {
          open: model.open,
          detail: h.props.detail,
          text: h.props.text,
          labels: h.props.labels,
          screenshotAlt: h.props.screenshotAlt,
          ...(h.props.svg === undefined ? {} : { svg: h.props.svg })
        },
        onEmit: {
          RequestedClose: ({ reason }) =>
            HarnessMessage.RequestedCloseSheet({ reason }),
          Settled: ({ open }) =>
            HarnessMessage.SettledSheet({ open }),
          RequestedOpenReview: ({ reviewId, decisionId }) =>
            HarnessMessage.RequestedOpenReview({ reviewId, decisionId })
        }
      })
    )
})

const harnessProps = (
  detail: typeof DecisionDetail.Type,
  extra: {
    readonly initialOpen?: boolean
    readonly text?: DecisionSheetText
    readonly svg?: ArchivedThumbnailSvg
    readonly labels?: DecisionSheetLabels
  } = {}
): HarnessProps => ({
  open: false,
  initialOpen: extra.initialOpen ?? true,
  detail,
  text: extra.text ?? text,
  labels: extra.labels ?? labels,
  screenshotAlt: "Screenshot at 800 px",
  ...(extra.svg === undefined ? {} : { svg: extra.svg })
})

const dialog = HtmlLocator.role("dialog", { name: labels.title })
const opener = HtmlLocator.role("button", { name: "Open details" })
const close = HtmlLocator.role("button", { name: labels.close })
const openItem = HtmlLocator.role("button", { name: labels.openItem })

describe("DecisionSheet", () => {
  it.effect("renders the header, close button, decision details, thumbnail and footer action", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(singleDetail(makeDecision("accepted-with-changes")))
      )

      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveAttributes({
        "data-slot": "sheet-content",
        "data-side": "right"
      })
      yield* play.expect(dialog).toHaveAttribute(
        "class",
        /review-desk-decision-sheet/u
      )
      yield* play.expect(Locator.attr("data-slot", "sheet-overlay"))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "sheet-header"))
        .toHaveText("Decision detailsD-0001")
      yield* play.expect(
        Locator.attr("data-slot", "sheet-header")
      ).toHaveAttribute("class", /review-desk-decision-sheet-header/u)
      yield* play.expect(
        HtmlLocator.role("heading", {
          name: labels.title,
          level: 2
        })
      ).toExist()
      yield* play.expect(
        Locator.attr("data-slot", "sheet-description")
      ).toHaveText("D-0001")
      yield* play.expect(
        Locator.inside(
          Locator.attr("data-slot", "sheet-description"),
          Locator.tag("code")
        )
      ).toHaveAttribute("class", /review-desk-decision-sheet-code/u)

      yield* play.expect(close).toExist()
      const closeAttrs = play.root.get(close).attrs
      if (closeAttrs === undefined) {
        return yield* Effect.die(new Error("DecisionSheet: close must be a button"))
      }
      expect(closeAttrs["type"]).toBe("button")
      expect(closeAttrs["data-slot"]).toBe("sheet-close")
      expect(closeAttrs["data-variant"]).toBe("ghost")
      expect(closeAttrs["data-size"]).toBe("icon-sm")
      expect(closeAttrs["aria-label"]).toBe(labels.close)
      expect(closeAttrs["class"]).toContain("review-desk-sheet-close")
      expect(closeAttrs["class"]).toContain("review-desk-decision-sheet-close")
      const closeIcon = play.root.get(
        Locator.inside(close, Locator.tag("svg"))
      )
      expect(closeIcon._tag).toBe("Element")
      if (closeIcon._tag === "Element") {
        expect(closeIcon.attrs["data-icon"]).toBe("inline-end")
        expect(closeIcon.attrs["class"]).toContain("lucide-x")
        expect(closeIcon.attrs["aria-hidden"]).toBe("true")
        expect(closeIcon.attrs["viewBox"]).toBe("0 0 24 24")
      }
      yield* play.expect(
        Locator.inside(close, Locator.tag("path"))
      ).toHaveCount(2)

      const badge = Locator.and(
        Locator.attr("data-slot", "badge"),
        Locator.text(labels.outcomes["accepted-with-changes"])
      )
      yield* play.expect(badge).toExist()
      yield* play.expect(badge).toHaveAttribute("data-variant", "secondary")
      yield* play.expect(
        Locator.className("review-desk-decision-sheet-label")
      ).toHaveText(text.label)

      const notes = Locator.className("review-desk-decision-note")
      yield* play.expect(notes).toHaveCount(2)
      const noteTexts = play.root.all(notes).map((note) =>
        Locator.textOf(note)
      )
      expect(noteTexts).toStrictEqual(text.notes)

      yield* play.expect(
        Locator.and(
          Locator.tag("h2"),
          Locator.text("Payment summary")
        )
      ).toHaveAttribute(
        "class",
        /review-desk-decision-sheet-review-title/u
      )
      yield* play.expect(
        Locator.and(
          Locator.tag("p"),
          Locator.text("Is the layout right?")
        )
      ).toHaveAttribute(
        "class",
        /review-desk-decision-sheet-question/u
      )
      yield* play.expect(Locator.tag("img")).toHaveAttributes({
        class: "review-desk-archived-thumbnail",
        src: shot.src,
        alt: "Screenshot at 800 px"
      })
      yield* play.expect(openItem).toExist()
      yield* play.expect(openItem).toHaveAttributes({
        type: "button",
        "data-slot": "button",
        "data-variant": "default"
      })
      yield* play.expect(
        Locator.attr("data-slot", "sheet-footer")
      ).toHaveText(labels.openItem)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("closes from the close button and an outside press and reports both reasons", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(singleDetail(makeDecision("accepted")), {
          initialOpen: false
        })
      )

      yield* play.expect(dialog).toBeAbsent()
      yield* play.focus(opener)
      yield* play.click(opener)
      yield* play.expect(dialog).toExist()
      yield* play.click(close)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(opener).toBeEnabled()

      yield* play.click(opener)
      yield* play.expect(dialog).toExist()
      yield* play.click(Locator.attr("data-slot", "sheet-overlay"))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(opener).toBeEnabled()

      expect(play.root.emitted).toStrictEqual([
        DecisionSheetEvents.RequestedClose({ reason: "close-press" }),
        DecisionSheetEvents.RequestedClose({ reason: "outside-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports opening the review without closing the sheet", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(
          singleDetail(makeDecision("rejected", { id: "D-0042" }))
        )
      )

      yield* play.click(openItem)
      yield* play.expect(dialog).toExist()
      expect(play.root.emitted).toStrictEqual([
        DecisionSheetEvents.RequestedOpenReview({
          reviewId: "review-1",
          decisionId: "D-0042"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows each outcome label and updates when the labels or detail change", () =>
    Effect.gen(function*() {
      for (const outcome of [
        "accepted",
        "accepted-with-changes",
        "rejected"
      ] as const) {
        const play = yield* HtmlPlay.make(
          Harness,
          harnessProps(singleDetail(makeDecision(outcome)))
        )
        yield* play.expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(labels.outcomes[outcome])
          )
        ).toExist()
      }

      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps(singleDetail(makeDecision("accepted")))
      )
      play.root.setProps({
        ...harnessProps(singleDetail(makeDecision("rejected"))),
        labels: {
          ...labels,
          title: "Döntés részletei",
          outcomes: {
            accepted: "Elfogadva",
            "accepted-with-changes": "Módosítással elfogadva",
            rejected: "Elutasítva"
          }
        }
      })
      yield* play.expect(
        HtmlLocator.role("dialog", { name: "Döntés részletei" })
      ).toExist()
      yield* play.expect(
        Locator.and(
          Locator.attr("data-slot", "badge"),
          Locator.text("Elutasítva")
        )
      ).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("omits notes when there are none, omits the image without a shot and shows a prepared SVG URL", () =>
    Effect.gen(function*() {
      const withoutNotes = yield* HtmlPlay.make(
        Harness,
        harnessProps(singleDetail(makeDecision("accepted")), {
          text: { label: "", notes: [] }
        })
      )
      yield* withoutNotes.expect(
        Locator.className("review-desk-decision-note")
      ).toHaveCount(0)
      yield* withoutNotes.expect(
        Locator.className("review-desk-decision-sheet-meta")
      ).toHaveText(labels.outcomes.accepted)

      const withoutShot = yield* HtmlPlay.make(
        Harness,
        harnessProps(textDetail(makeDecision("accepted")))
      )
      yield* withoutShot.expect(Locator.tag("img")).toHaveCount(0)

      const svgShot: Shot = {
        ...shot,
        id: "shot-svg",
        src: "/media/decision-diagram.svg"
      }
      const svg: ArchivedThumbnailSvg = {
        source: svgShot.src,
        url: "blob:decision-diagram"
      }
      const withSvg = yield* HtmlPlay.make(
        Harness,
        harnessProps(singleDetail(makeDecision("accepted"), [svgShot]), {
          svg
        })
      )
      yield* withSvg.expect(Locator.tag("img")).toHaveAttributes({
        class: "review-desk-archived-thumbnail",
        src: "blob:decision-diagram",
        alt: "Screenshot at 800 px"
      })

      const staleSvg = yield* HtmlPlay.make(
        Harness,
        harnessProps(singleDetail(makeDecision("accepted"), [svgShot]), {
          svg: { source: "/media/other.svg", url: "blob:other" }
        })
      )
      yield* staleSvg.expect(Locator.tag("img")).toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("DecisionSheetEvents", () => {
  it("constructs the typed events with their fields", () => {
    expect(
      DecisionSheetEvents.RequestedClose({ reason: "escape-key" })
    ).toStrictEqual({ _tag: "RequestedClose", reason: "escape-key" })
    expect(DecisionSheetEvents.Settled({ open: false })).toStrictEqual({
      _tag: "Settled",
      open: false
    })
    expect(
      DecisionSheetEvents.RequestedOpenReview({
        reviewId: "review-1",
        decisionId: "D-0001"
      })
    ).toStrictEqual({
      _tag: "RequestedOpenReview",
      reviewId: "review-1",
      decisionId: "D-0001"
    })
  })
})
