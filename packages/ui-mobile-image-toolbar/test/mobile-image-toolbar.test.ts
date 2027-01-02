import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  MobileImageToolbar,
  MobileImageToolbarEvents,
  MobileImageToolbarLabels,
  MobileImageToolbarViews,
  MobileImageToolbarWidthChoice,
  MobileImageToolbarZoomChoice
} from "../src/mobile-image-toolbar.ts"

const TestImageView = Schema.Literals([
  "side",
  "stack",
  "slider",
  "fade",
  "difference"
])

const TestImageSize = Schema.Union([Schema.Literal("fit"), Schema.Number])

const WIDTHS: Array<MobileImageToolbarWidthChoice> = [
  { value: 390, label: "390 px" },
  { value: 768, label: "768 px" }
]

const ZOOMS: Array<MobileImageToolbarZoomChoice> = [
  { value: "fit", label: "Illesztés" },
  { value: 100, label: "100%" },
  { value: 200, label: "200%" }
]

const VIEWS: MobileImageToolbarViews = {
  side: "Egymás mellett",
  stack: "Egymás alatt",
  slider: "Húzó",
  fade: "Áttűnés",
  difference: "Különbség"
}

const LABELS: MobileImageToolbarLabels = {
  settings: "Képbeállítások",
  settingsHint: "A választás azonnal látszik a képpáron.",
  close: "Bezárás",
  width: "Szélesség",
  view: "Nézet",
  size: "Méret",
  done: "Kész",
  markTitle: "Jelölések",
  draw: "Rajzolás",
  cancel: "Mégse",
  mobileHint: "Jelölni az egymás melletti vagy alatti nézetben lehet."
}

const HarnessProps = Schema.Struct({
  initialWidth: Schema.optional(Schema.Number),
  initialView: Schema.optional(TestImageView),
  initialSize: Schema.optional(TestImageSize),
  initialVisible: Schema.optional(Schema.Boolean),
  initialDrawing: Schema.optional(Schema.Boolean),
  draftOpen: Schema.optional(Schema.Boolean),
  canDraw: Schema.optional(Schema.Boolean),
  canToggleVisible: Schema.optional(Schema.Boolean),
  widths: Schema.optional(Schema.Array(MobileImageToolbarWidthChoice)),
  views: Schema.optional(MobileImageToolbarViews),
  zooms: Schema.optional(Schema.Array(MobileImageToolbarZoomChoice)),
  labels: Schema.optional(MobileImageToolbarLabels)
})

const HarnessModel = Schema.Struct({
  width: Schema.Number,
  view: TestImageView,
  size: TestImageSize,
  marksVisible: Schema.Boolean,
  drawing: Schema.Boolean
})

const HarnessMessage = UiSchema.TaggedEnum({
  ChangedWidth: { width: Schema.Number },
  ChangedView: { view: TestImageView },
  ChangedSize: { size: TestImageSize },
  ChangedMarksVisible: { visible: Schema.Boolean },
  ChangedDrawing: { drawing: Schema.Boolean }
})

const Harness = Html.component({
  name: "MobileImageToolbarHarness",
  props: HarnessProps,
  model: HarnessModel,
  message: HarnessMessage,
  events: MobileImageToolbarEvents
}).make({
  init: ($) => ({
    width: $.props.initialWidth ?? 390,
    view: $.props.initialView ?? "side",
    size: $.props.initialSize ?? "fit",
    marksVisible: $.props.initialVisible ?? true,
    drawing: $.props.initialDrawing ?? false
  }),
  update: {
    ChangedWidth: ($, { width }) =>
      $.evolve({ width }).emit(
        MobileImageToolbarEvents.ChangedWidth({ width })
      ),
    ChangedView: ($, { view }) =>
      $.evolve({ view }).emit(MobileImageToolbarEvents.ChangedView({ view })),
    ChangedSize: ($, { size }) =>
      $.evolve({ size }).emit(MobileImageToolbarEvents.ChangedSize({ size })),
    ChangedMarksVisible: ($, { visible }) =>
      $.evolve({ marksVisible: visible }).emit(
        MobileImageToolbarEvents.ChangedMarksVisible({ visible })
      ),
    ChangedDrawing: ($, { drawing }) =>
      $.evolve({ drawing }).emit(
        MobileImageToolbarEvents.ChangedDrawing({ drawing })
      )
  },
  view: (h, model) =>
    h.div.class("mobile-image-toolbar-harness").children(
      MobileImageToolbar(h, {
        props: {
          widths: h.props.widths ?? WIDTHS,
          width: model.width,
          views: h.props.views ?? VIEWS,
          view: model.view,
          zooms: h.props.zooms ?? ZOOMS,
          size: model.size,
          draftOpen: h.props.draftOpen === true,
          marks: {
            visible: model.marksVisible,
            drawing: model.drawing,
            canDraw: h.props.canDraw !== false,
            canToggleVisible: h.props.canToggleVisible !== false
          },
          labels: h.props.labels ?? LABELS
        },
        onEmit: {
          ChangedWidth: ({ width }) => HarnessMessage.ChangedWidth({ width }),
          ChangedView: ({ view }) => HarnessMessage.ChangedView({ view }),
          ChangedSize: ({ size }) => HarnessMessage.ChangedSize({ size }),
          ChangedMarksVisible: ({ visible }) =>
            HarnessMessage.ChangedMarksVisible({ visible }),
          ChangedDrawing: ({ drawing }) =>
            HarnessMessage.ChangedDrawing({ drawing })
        }
      }),
      h.span
        .attr("role", "status")
        .children(
          `${String(model.width)}|${model.view}|${String(model.size)}|${String(model.marksVisible)}|${String(model.drawing)}`
        )
    )
})

const rootLocator = Locator.testId("image-toolbar")
const triggerLocator = Locator.attr("data-slot", "sheet-trigger")
const statusLocator = Locator.attr("role", "status")
const dialogLocator = HtmlLocator.role("dialog", { name: "Képbeállítások" })
const marksButtonLocator = HtmlLocator.role("button", { name: "Jelölések" })
const drawToggleLocator = Locator.attr("data-image-draw-toggle")

describe("MobileImageToolbar", () => {
  it.effect("renders the collapsed trigger, mark controls and view hint", () =>
    Effect.gen(function*() {
      const fitted = yield* HtmlPlay.make(Harness, {})

      yield* fitted
        .expect(rootLocator).toHaveAttributes({
          class: "review-desk-mobile-image-toolbar",
          "data-testid": "image-toolbar"
        })
      yield* fitted
        .expect(triggerLocator).toHaveAttributes({
          "data-slot": "sheet-trigger",
          "data-variant": "outline",
          "aria-haspopup": "dialog",
          "aria-expanded": "false"
        })
      yield* fitted
        .expect(triggerLocator).toHaveText("390Egymás mellett")
      yield* fitted
        .expect(
          Locator.inside(
            triggerLocator,
            Locator.className("review-desk-mobile-image-toolbar-width")
          )
        ).toHaveText("390")
      yield* fitted
        .expect(
          Locator.inside(
            triggerLocator,
            Locator.className("review-desk-mobile-image-toolbar-mode-label")
          )
        ).toHaveText("Egymás mellett")
      yield* fitted
        .expect(Locator.attr("aria-label", "Illesztés")).toExist()
      yield* fitted
        .expect(Locator.attr("aria-label", "Képbeállítások")).toExist()
      yield* fitted
        .expect(marksButtonLocator).toHaveAttributes({
          "aria-pressed": "true",
          "data-slot": "button",
          "data-variant": "outline"
        })
      yield* fitted
        .expect(
          Locator.inside(marksButtonLocator, Locator.className("lucide-eye"))
        ).toExist()
      yield* fitted
        .expect(
          Locator.inside(
            marksButtonLocator,
            Locator.attr("data-icon", "inline-start")
          )
        ).toExist()
      yield* fitted
        .expect(HtmlLocator.role("button", { name: "Rajzolás" }))
        .toHaveAttributes({
          "aria-pressed": "false",
          "data-slot": "button",
          "data-variant": "default"
        })
      yield* fitted
        .expect(drawToggleLocator).toExist()
      yield* fitted
        .expect(
          Locator.inside(drawToggleLocator, Locator.className("lucide-pencil-line"))
        ).toExist()
      yield* fitted
        .expect(dialogLocator).toBeAbsent()
      yield* fitted
        .expect(Locator.attr("data-slot", "sheet-portal")).toBeAbsent()
      yield* fitted
        .expect(statusLocator).toHaveText("390|side|fit|true|false")

      const zoomed = yield* HtmlPlay.make(Harness, { initialSize: 200 })

      yield* zoomed
        .expect(triggerLocator).toHaveText("390Egymás mellett200%")
      yield* zoomed
        .expect(Locator.attr("aria-label", "Illesztés")).toBeAbsent()
      yield* zoomed
        .expect(Locator.attr("aria-label", "Képbeállítások")).toExist()
      yield* zoomed
        .expect(statusLocator).toHaveText("390|side|200|true|false")

      const hiddenMarks = yield* HtmlPlay.make(Harness, {
        initialView: "fade"
      })

      yield* hiddenMarks
        .expect(marksButtonLocator).toBeAbsent()
      yield* hiddenMarks
        .expect(drawToggleLocator).toBeAbsent()
      yield* hiddenMarks
        .expect(Locator.text(LABELS.mobileHint)).toExist()
      yield* hiddenMarks
        .expect(statusLocator).toHaveText("390|fade|fit|true|false")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens the settings sheet, reports every choice and closes from both close buttons", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const doneButton = HtmlLocator.role("button", { name: "Kész" })
      const cornerClose = HtmlLocator.role("button", { name: "Bezárás" })
      const widthGroup = HtmlLocator.role("group", { name: "Szélesség" })
      const viewGroup = HtmlLocator.role("group", { name: "Nézet" })
      const sizeGroup = HtmlLocator.role("group", { name: "Méret" })
      const width390 = HtmlLocator.role("button", { name: "390 px" })
      const width768 = HtmlLocator.role("button", { name: "768 px" })
      const sideButton = HtmlLocator.role("button", { name: "Egymás mellett" })
      const stackButton = HtmlLocator.role("button", { name: "Egymás alatt" })
      const fitButton = HtmlLocator.role("button", { name: "Illesztés" })
      const doubleButton = HtmlLocator.role("button", { name: "200%" })

      yield* play.expect(dialogLocator).toBeAbsent()
      yield* play.click(triggerLocator)
      yield* play.expect(dialogLocator).toExist()
      yield* play.expect(triggerLocator).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      yield* play.expect(dialogLocator).toHaveAttributes({
        "data-slot": "sheet-content",
        "data-side": "bottom"
      })
      yield* play.expect(
        Locator.and(
          dialogLocator,
          Locator.className("review-desk-mobile-image-toolbar-sheet")
        )
      ).toExist()
      yield* play.expect(
        Locator.inside(
          dialogLocator,
          Locator.className("review-desk-sheet-close")
        )
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("heading", { name: "Képbeállítások", level: 2 })
      ).toExist()
      yield* play.expect(
        Locator.text("A választás azonnal látszik a képpáron.")
      ).toExist()

      const { attrs } = play.root.get(dialogLocator)
      if (attrs === undefined) {
        return yield* Effect.die(
          new Error("MobileImageToolbar: the dialog popup must be an element")
        )
      }
      const labelledBy = attrs["aria-labelledby"]
      const describedBy = attrs["aria-describedby"]
      expect(labelledBy).toBeDefined()
      expect(describedBy).toBeDefined()
      if (labelledBy === undefined || describedBy === undefined) return
      yield* play.expect(Locator.attr("id", labelledBy)).toHaveText(
        "Képbeállítások"
      )
      yield* play.expect(Locator.attr("id", describedBy)).toHaveText(
        "A választás azonnal látszik a képpáron."
      )

      yield* play.expect(widthGroup).toHaveAttributes({
        "aria-label": "Szélesség",
        role: "group",
        "data-slot": "toggle-group",
        "data-variant": "segment",
        "data-size": "default",
        "data-spacing": "1",
        "data-orientation": "horizontal"
      })
      yield* play.expect(viewGroup).toHaveAttributes({
        "aria-label": "Nézet",
        "data-slot": "toggle-group",
        "data-variant": "segment",
        "data-spacing": "1"
      })
      yield* play.expect(sizeGroup).toHaveAttributes({
        "aria-label": "Méret",
        "data-slot": "toggle-group",
        "data-variant": "segment",
        "data-spacing": "1"
      })
      yield* play.expect(width390).toHaveAttributes({
        "aria-label": "390 px",
        "aria-pressed": "true",
        "data-slot": "toggle-group-item",
        "data-variant": "segment"
      })
      yield* play.expect(width390).toHaveText("390")
      yield* play.expect(width768).toHaveText("768")
      yield* play.expect(width768).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(
        Locator.and(
          width390,
          Locator.className("review-desk-mobile-image-toolbar-choice")
        )
      ).toExist()
      yield* play.expect(sideButton).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(stackButton).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(
        Locator.inside(
          sideButton,
          Locator.className("review-desk-mobile-image-toolbar-view-icon")
        )
      ).toExist()
      yield* play.expect(
        Locator.inside(sideButton, Locator.className("lucide-columns-2"))
      ).toExist()
      yield* play.expect(
        Locator.inside(sideButton, Locator.attr("aria-hidden", "true"))
      ).toExist()
      yield* play.expect(fitButton).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(doubleButton).toHaveText("200%")
      yield* play.expect(
        Locator.inside(
          dialogLocator,
          Locator.className("review-desk-mobile-image-toolbar-width-value")
        )
      ).toHaveText("390 px")
      yield* play.expect(doneButton).toHaveText("Kész")
      yield* play.expect(doneButton).toHaveAttribute("data-slot", "sheet-close")
      yield* play.expect(
        Locator.inside(
          dialogLocator,
          Locator.className("review-desk-mobile-image-toolbar-done")
        )
      ).toExist()

      yield* play.focus(width390)
      yield* play.expect(width390).toBeFocused()
      yield* play.keydown(width390, "ArrowRight")
      yield* play.expect(width768).toBeFocused()
      yield* play.keydown(width768, "ArrowLeft")
      yield* play.expect(width390).toBeFocused()

      yield* play.click(width768)
      yield* play.expect(width768).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(width390).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("768|side|fit|true|false")
      yield* play.expect(
        Locator.inside(
          dialogLocator,
          Locator.className("review-desk-mobile-image-toolbar-width-value")
        )
      ).toHaveText("768 px")

      yield* play.click(stackButton)
      yield* play.expect(stackButton).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(sideButton).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("768|stack|fit|true|false")

      yield* play.click(doubleButton)
      yield* play.expect(doubleButton).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(fitButton).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("768|stack|200|true|false")

      yield* play.click(doneButton)
      yield* play.expect(dialogLocator).toBeAbsent()
      yield* play.expect(triggerLocator).toHaveAttribute(
        "aria-expanded",
        "false"
      )

      yield* play.click(triggerLocator)
      yield* play.expect(dialogLocator).toExist()
      yield* play.click(cornerClose)
      yield* play.expect(dialogLocator).toBeAbsent()
      yield* play.expect(triggerLocator).toHaveAttribute(
        "aria-expanded",
        "false"
      )

      yield* play.click(triggerLocator)
      yield* play.expect(dialogLocator).toExist()
      yield* play.click(cornerClose)
      yield* play.expect(dialogLocator).toBeAbsent()
      yield* play.expect(triggerLocator).toHaveAttribute(
        "aria-expanded",
        "false"
      )

      yield* play.click(marksButtonLocator)
      yield* play.expect(marksButtonLocator).toHaveAttribute(
        "aria-pressed",
        "false"
      )
      yield* play.expect(
        Locator.inside(
          marksButtonLocator,
          Locator.className("lucide-eye-off")
        )
      ).toExist()
      yield* play.expect(statusLocator).toHaveText(
        "768|stack|200|false|false"
      )

      yield* play.click(drawToggleLocator)
      yield* play.expect(drawToggleLocator).toHaveAttribute(
        "aria-pressed",
        "true"
      )
      yield* play.expect(
        HtmlLocator.role("button", { name: "Mégse" })
      ).toExist()
      yield* play.expect(statusLocator).toHaveText(
        "768|stack|200|false|true"
      )

      yield* play.click(drawToggleLocator)
      yield* play.expect(drawToggleLocator).toHaveAttribute(
        "aria-pressed",
        "false"
      )
      yield* play.expect(HtmlLocator.role("button", { name: "Rajzolás" }))
        .toExist()
      yield* play.expect(statusLocator).toHaveText(
        "768|stack|200|false|false"
      )

      expect(play.root.emitted).toStrictEqual([
        MobileImageToolbarEvents.ChangedWidth({ width: 768 }),
        MobileImageToolbarEvents.ChangedView({ view: "stack" }),
        MobileImageToolbarEvents.ChangedSize({ size: 200 }),
        MobileImageToolbarEvents.ChangedMarksVisible({ visible: false }),
        MobileImageToolbarEvents.ChangedDrawing({ drawing: true }),
        MobileImageToolbarEvents.ChangedDrawing({ drawing: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("hides the mark controls and shows the hint in views without marks", () =>
    Effect.gen(function*() {
      for (const view of ["slider", "fade", "difference"] as const) {
        const play = yield* HtmlPlay.make(Harness, { initialView: view })
        yield* play.expect(marksButtonLocator).toBeAbsent()
        yield* play.expect(drawToggleLocator).toBeAbsent()
        yield* play.expect(Locator.text(LABELS.mobileHint)).toExist()
        yield* play.expect(statusLocator).toHaveText(
          `390|${view}|fit|true|false`
        )
        expect(play.root.emitted).toStrictEqual([])
      }
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps disabled mark controls inert and reports nothing", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        canDraw: false,
        canToggleVisible: false,
        initialVisible: false
      })

      yield* play.expect(marksButtonLocator).toBeDisabled()
      yield* play.expect(marksButtonLocator).toHaveAttribute(
        "aria-pressed",
        "false"
      )
      yield* play.expect(
        Locator.inside(
          marksButtonLocator,
          Locator.className("lucide-eye-off")
        )
      ).toExist()
      yield* play.expect(drawToggleLocator).toBeDisabled()
      yield* play.expect(statusLocator).toHaveText("390|side|fit|false|false")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("disables width and view choices while a draft is open but keeps zoom enabled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { draftOpen: true })
      const width768 = HtmlLocator.role("button", { name: "768 px" })
      const stackButton = HtmlLocator.role("button", { name: "Egymás alatt" })
      const doubleButton = HtmlLocator.role("button", { name: "200%" })

      yield* play.click(triggerLocator)
      yield* play.expect(dialogLocator).toExist()
      yield* play.expect(
        HtmlLocator.role("group", { name: "Szélesség" })
      ).toHaveAttribute("data-disabled")
      yield* play.expect(
        HtmlLocator.role("group", { name: "Nézet" })
      ).toHaveAttribute("data-disabled")
      yield* play.expect(width768).toBeDisabled()
      yield* play.expect(stackButton).toBeDisabled()

      yield* play.fire(width768, "click", {})
      yield* play.fire(stackButton, "click", {})
      yield* play.expect(statusLocator).toHaveText("390|side|fit|true|false")
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(doubleButton)
      yield* play.expect(statusLocator).toHaveText("390|side|200|true|false")
      expect(play.root.emitted).toStrictEqual([
        MobileImageToolbarEvents.ChangedSize({ size: 200 })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("takes every label and choice from the caller", () =>
    Effect.gen(function*() {
      const labels: MobileImageToolbarLabels = {
        settings: "Image settings",
        settingsHint: "Changes show on the picture pair at once.",
        close: "Dismiss",
        width: "Width",
        view: "View",
        size: "Size",
        done: "Apply",
        markTitle: "Annotations",
        draw: "Draw",
        cancel: "Stop",
        mobileHint: "Annotations need a side view."
      }
      const views: MobileImageToolbarViews = {
        side: "Side by side",
        stack: "Stacked",
        slider: "Wipe",
        fade: "Crossfade",
        difference: "Difference"
      }
      const widths: Array<MobileImageToolbarWidthChoice> = [
        { value: 360, label: "360 px" },
        { value: 640, label: "640 px" }
      ]
      const zooms: Array<MobileImageToolbarZoomChoice> = [
        { value: "fit", label: "Fit" },
        { value: 125, label: "125%" }
      ]
      const play = yield* HtmlPlay.make(Harness, {
        initialWidth: 360,
        initialSize: "fit",
        labels,
        views,
        widths,
        zooms
      })
      const dialog = HtmlLocator.role("dialog", { name: "Image settings" })
      const cornerClose = HtmlLocator.role("button", { name: "Dismiss" })

      yield* play.expect(triggerLocator).toHaveText("360Side by side")
      yield* play.expect(Locator.attr("aria-label", "Fit")).toExist()
      yield* play.click(triggerLocator)
      yield* play.expect(dialog).toExist()
      yield* play.expect(Locator.text(labels.settingsHint)).toExist()
      yield* play.expect(
        HtmlLocator.role("group", { name: "Width" })
      ).toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "View" }))
        .toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "Size" }))
        .toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: "360 px" })
      ).toHaveText("360")
      yield* play.click(HtmlLocator.role("button", { name: "640 px" }))
      yield* play.expect(statusLocator).toHaveText("640|side|fit|true|false")
      yield* play.click(HtmlLocator.role("button", { name: "Stacked" }))
      yield* play.expect(statusLocator).toHaveText("640|stack|fit|true|false")
      yield* play.click(HtmlLocator.role("button", { name: "125%" }))
      yield* play.expect(statusLocator).toHaveText("640|stack|125|true|false")
      yield* play.expect(
        HtmlLocator.role("button", { name: "Apply" })
      ).toHaveText("Apply")
      yield* play.click(cornerClose)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("button", { name: "Annotations" })
      ).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Draw" }))
        .toExist()

      expect(play.root.emitted).toStrictEqual([
        MobileImageToolbarEvents.ChangedWidth({ width: 640 }),
        MobileImageToolbarEvents.ChangedView({ view: "stack" }),
        MobileImageToolbarEvents.ChangedSize({ size: 125 })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
