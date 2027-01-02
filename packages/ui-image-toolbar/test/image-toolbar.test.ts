import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  ImageToolbar,
  ImageToolbarEvents,
  ImageToolbarLabels,
  ImageToolbarPopup,
  ImageToolbarViews,
  ImageToolbarWidthChoice,
  ImageToolbarZoomChoice
} from "../src/image-toolbar.ts"

const TestImageView = Schema.Literals([
  "side",
  "stack",
  "slider",
  "fade",
  "difference"
])

const TestImageSize = Schema.Union([Schema.Literal("fit"), Schema.Number])

const WIDTHS: Array<ImageToolbarWidthChoice> = [
  {
    value: 390,
    label: "390 px",
    hint: "A 390 képpont széles képernyőn készült képek."
  },
  {
    value: 768,
    label: "768 px",
    hint: "A 768 képpont széles képernyőn készült képek."
  }
]

const ZOOMS: Array<ImageToolbarZoomChoice> = [
  {
    value: "fit",
    label: "Illesztés",
    hint: "A kép a rendelkezésre álló helyhez igazodik, de az eredeti méreténél nem lesz nagyobb."
  },
  {
    value: 100,
    label: "100%",
    hint: "A kép az eredeti méretében látszik."
  },
  {
    value: 200,
    label: "200%",
    hint: "A kép kétszeres méretben látszik."
  }
]

const VIEWS: ImageToolbarViews = {
  side: {
    label: "Egymás mellett",
    hint: "A két kép egymás mellett áll."
  },
  stack: {
    label: "Egymás alatt",
    hint: "A két kép egymás alatt áll, mindegyik a teljes szélességet kapja."
  },
  slider: {
    label: "Húzó",
    hint: "A két kép egymáson van, a fogantyú húzásával váltasz köztük."
  },
  fade: {
    label: "Áttűnés",
    hint: "A két kép egymáson van, a csúszkával állítod, melyik mennyire látszik."
  },
  difference: {
    label: "Különbség",
    hint: "Csak az eltérés látszik: ami egyezik, fekete, ami eltér, világos."
  }
}

const LABELS: ImageToolbarLabels = {
  width: "Szélesség",
  view: "Nézet",
  size: "Méret",
  markTitle: "Jelölések",
  drawToggle: "Jelölés rajzolása",
  toggleHint:
    "Megmutatja vagy elrejti a képre rajzolt jelöléseket. Rajzolni csak látható jelölések mellett lehet.",
  drawHint: "Húzz keretet a képre, és írd mellé, mit látsz ott.",
  marksHint:
    "A jelölések az Egymás mellett és az Egymás alatt nézetben látszanak",
  settings: "Képbeállítások",
  settingsHint: "A választás azonnal látszik a képpáron.",
  close: "Bezárás",
  done: "Kész",
  draw: "Rajzolás",
  cancel: "Mégse",
  mobileHint: "Jelölni az egymás melletti vagy alatti nézetben lehet."
}

const HINTS: ReadonlyArray<string> = [
  ...WIDTHS.map((entry) => entry.hint),
  ...Object.values(VIEWS).map((entry) => entry.hint),
  ...ZOOMS.map((entry) => entry.hint),
  LABELS.toggleHint,
  LABELS.drawHint
]

const HarnessProps = Schema.Struct({
  initialWidth: Schema.optional(Schema.Number),
  initialView: Schema.optional(TestImageView),
  initialSize: Schema.optional(TestImageSize),
  initialVisible: Schema.optional(Schema.Boolean),
  initialDrawing: Schema.optional(Schema.Boolean),
  draftOpen: Schema.optional(Schema.Boolean),
  paired: Schema.optional(Schema.Boolean),
  mobile: Schema.optional(Schema.Boolean),
  canDraw: Schema.optional(Schema.Boolean),
  canToggleVisible: Schema.optional(Schema.Boolean),
  popup: Schema.optional(ImageToolbarPopup),
  widths: Schema.optional(Schema.Array(ImageToolbarWidthChoice)),
  views: Schema.optional(ImageToolbarViews),
  zooms: Schema.optional(Schema.Array(ImageToolbarZoomChoice)),
  labels: Schema.optional(ImageToolbarLabels)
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
  name: "ImageToolbarHarness",
  props: HarnessProps,
  model: HarnessModel,
  message: HarnessMessage,
  events: ImageToolbarEvents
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
      $.evolve({ width }).emit(ImageToolbarEvents.ChangedWidth({ width })),
    ChangedView: ($, { view }) =>
      $.evolve({ view }).emit(ImageToolbarEvents.ChangedView({ view })),
    ChangedSize: ($, { size }) =>
      $.evolve({ size }).emit(ImageToolbarEvents.ChangedSize({ size })),
    ChangedMarksVisible: ($, { visible }) =>
      $.evolve({ marksVisible: visible }).emit(
        ImageToolbarEvents.ChangedMarksVisible({ visible })
      ),
    ChangedDrawing: ($, { drawing }) =>
      $.evolve({ drawing }).emit(
        ImageToolbarEvents.ChangedDrawing({ drawing })
      )
  },
  view: (h, model) => {
    const popup = h.props.popup
    return h.div.class("image-toolbar-harness").children(
      ImageToolbar(h, {
        props: {
          widths: h.props.widths ?? WIDTHS,
          width: model.width,
          paired: h.props.paired !== false,
          mobile: h.props.mobile === true,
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
          labels: h.props.labels ?? LABELS,
          ...(popup === undefined ? {} : { popup })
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
  }
})

const rootLocator = Locator.testId("image-toolbar")
const statusLocator = Locator.attr("role", "status")
const widthGroupLocator = HtmlLocator.role("group", { name: "Szélesség" })
const viewGroupLocator = HtmlLocator.role("group", { name: "Nézet" })
const sizeGroupLocator = HtmlLocator.role("group", { name: "Méret" })
const width390Locator = HtmlLocator.role("button", { name: "390 px" })
const width768Locator = HtmlLocator.role("button", { name: "768 px" })
const sideLocator = HtmlLocator.role("button", { name: "Egymás mellett" })
const stackLocator = HtmlLocator.role("button", { name: "Egymás alatt" })
const sliderLocator = HtmlLocator.role("button", { name: "Húzó" })
const fadeLocator = HtmlLocator.role("button", { name: "Áttűnés" })
const differenceLocator = HtmlLocator.role("button", { name: "Különbség" })
const fitLocator = HtmlLocator.role("button", { name: "Illesztés" })
const hundredLocator = HtmlLocator.role("button", { name: "100%" })
const doubleLocator = HtmlLocator.role("button", { name: "200%" })
const marksSwitchLocator = HtmlLocator.role("switch", { name: "Jelölések" })
const drawToggleLocator = HtmlLocator.role("button", {
  name: "Jelölés rajzolása"
})

describe("ImageToolbar", () => {
  it.effect("renders the paired inline groups, tooltips and mark controls", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})

      yield* play
        .expect(rootLocator).toHaveAttributes({
          class: "review-desk-image-toolbar",
          "data-testid": "image-toolbar"
        })
      yield* play
        .expect(
          Locator.and(
            widthGroupLocator,
            Locator.className("review-desk-image-toolbar-group")
          )
        ).toExist()
      yield* play
        .expect(widthGroupLocator).toHaveAttributes({
          "aria-label": "Szélesség",
          role: "group",
          "data-slot": "toggle-group",
          "data-variant": "outline",
          "data-size": "default",
          "data-spacing": "2",
          "data-orientation": "horizontal"
        })
      yield* play
        .expect(viewGroupLocator).toHaveAttributes({
          "aria-label": "Nézet",
          "data-variant": "outline"
        })
      yield* play
        .expect(sizeGroupLocator).toHaveAttributes({
          "aria-label": "Méret",
          "data-variant": "outline"
        })
      yield* play
        .expect(width390Locator).toHaveAccessibleName("390 px")
      yield* play
        .expect(width390Locator).toHaveAttributes({
          type: "button",
          "aria-pressed": "true",
          "data-slot": "tooltip-trigger",
          "data-variant": "outline",
          "data-size": "default"
        })
      yield* play
        .expect(width390Locator).toHaveText("390 px")
      yield* play
        .expect(
          Locator.and(
            width390Locator,
            Locator.className("review-desk-toggle-group-item")
          )
        ).toExist()
      yield* play
        .expect(
          Locator.and(
            width390Locator,
            Locator.className("review-desk-tooltip-trigger")
          )
        ).toExist()
      yield* play
        .expect(width390Locator).toHaveAttribute("aria-describedby")
      yield* play
        .expect(width768Locator).toHaveAttribute("aria-pressed", "false")
      yield* play
        .expect(width768Locator).toHaveText("768 px")
      yield* play
        .expect(sideLocator).toHaveAttribute("aria-pressed", "true")
      yield* play
        .expect(stackLocator).toHaveAttribute("aria-pressed", "false")
      yield* play
        .expect(stackLocator).toHaveText("Egymás alatt")
      yield* play
        .expect(sliderLocator).toHaveText("Húzó")
      yield* play
        .expect(fadeLocator).toHaveText("Áttűnés")
      yield* play
        .expect(differenceLocator).toHaveText("Különbség")
      yield* play
        .expect(sideLocator).toHaveAttribute("data-slot", "tooltip-trigger")
      yield* play
        .expect(fitLocator).toHaveAttribute("aria-pressed", "true")
      yield* play
        .expect(fitLocator).toHaveText("Illesztés")
      yield* play
        .expect(fitLocator).toHaveAttribute("data-slot", "tooltip-trigger")
      yield* play
        .expect(hundredLocator).toHaveText("100%")
      yield* play
        .expect(doubleLocator).toHaveText("200%")
      yield* play
        .expect(doubleLocator).toHaveAttribute("aria-pressed", "false")
      yield* play
        .expect(Locator.text(LABELS.marksHint)).toBeAbsent()
      yield* play
        .expect(HtmlLocator.role("alert")).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-slot", "field")).toHaveAttributes({
          class: "review-desk-field review-desk-image-toolbar-mark-field",
          role: "group",
          "data-slot": "field",
          "data-orientation": "horizontal"
        })
      yield* play
        .expect(Locator.attr("data-slot", "field-label")).toHaveAttributes({
          class: "review-desk-label review-desk-field-label",
          "data-slot": "field-label"
        })
      yield* play
        .expect(Locator.attr("data-slot", "field-label")).toHaveText(
          "Jelölések"
        )
      yield* play
        .expect(Locator.attr("data-slot", "field-label")).toHaveAttribute("for")
      yield* play
        .expect(marksSwitchLocator).toHaveAccessibleName("Jelölések")
      yield* play
        .expect(marksSwitchLocator).toHaveAttributes({
          type: "button",
          role: "switch",
          "aria-checked": "true",
          "data-slot": "tooltip-trigger",
          "data-size": "default"
        })
      yield* play
        .expect(marksSwitchLocator).toHaveAttribute("data-checked")
      yield* play
        .expect(marksSwitchLocator).toHaveAttribute("aria-describedby")
      yield* play
        .expect(
          Locator.and(
            marksSwitchLocator,
            Locator.className("review-desk-switch")
          )
        ).toExist()
      yield* play
        .expect(drawToggleLocator).toHaveAccessibleName("Jelölés rajzolása")
      yield* play
        .expect(drawToggleLocator).toHaveAttributes({
          type: "button",
          "aria-pressed": "false",
          "data-slot": "tooltip-trigger",
          "data-variant": "outline",
          "data-size": "default"
        })
      yield* play
        .expect(drawToggleLocator).toHaveAttribute("data-image-draw-toggle")
      yield* play
        .expect(drawToggleLocator).toHaveAttribute("aria-describedby")
      yield* play
        .expect(
          Locator.and(drawToggleLocator, Locator.className("review-desk-toggle"))
        ).toExist()

      for (const hint of HINTS) {
        yield* play
          .expect(Locator.text(hint))
          .toHaveAttributes({
            role: "tooltip",
            "data-slot": "tooltip-content"
          })
        yield* play
          .expect(Locator.text(hint))
          .toHaveAttribute("data-closed")
      }
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the inline toolbar without a paired view and links the label to the switch", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        paired: false,
        mobile: true,
        initialView: "fade"
      })

      yield* play.expect(viewGroupLocator).toBeAbsent()
      yield* play.expect(widthGroupLocator).toExist()
      yield* play.expect(sizeGroupLocator).toExist()
      yield* play.expect(Locator.attr("data-slot", "sheet-trigger")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent()
      yield* play.expect(marksSwitchLocator).toExist()
      yield* play.expect(drawToggleLocator).toExist()
      yield* play.expect(Locator.text(LABELS.marksHint)).toExist()
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(
        LABELS.marksHint
      )

      const { attrs } = play.root.get(marksSwitchLocator)
      if (attrs === undefined) {
        return yield* Effect.die(
          new Error("ImageToolbar: the switch must be an element")
        )
      }
      const switchId = attrs["id"]
      expect(switchId).toBeDefined()
      if (switchId === undefined) return
      yield* play.expect(marksSwitchLocator).toHaveAttribute("id", switchId)
      yield* play.expect(Locator.attr("for", switchId)).toHaveText(
        "Jelölések"
      )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("leaves Escape available on the draw toggle but shows its hint on hover", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const hint = Locator.text(LABELS.drawHint)
      yield* play.focus(drawToggleLocator)
      yield* play.expect(hint).toHaveAttribute("data-closed")
      yield* play.expect(drawToggleLocator).toHaveAttribute("data-popup-open", false)
      yield* play.fire(drawToggleLocator, "pointerenter", { pointerType: "mouse" })
      yield* play.expect(hint).toHaveAttribute("data-open")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("opens tooltips on focus and reports every inline choice once", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const hint390 = WIDTHS[0]?.hint
      const hint768 = WIDTHS[1]?.hint
      if (hint390 === undefined || hint768 === undefined) {
        return yield* Effect.die(new Error("ImageToolbar: width hints missing"))
      }

      yield* play.expect(Locator.text(hint390)).toHaveAttribute("data-closed")
      yield* play.focus(width390Locator)
      yield* play.expect(Locator.text(hint390)).toHaveAttribute("data-open")
      yield* play.expect(Locator.text(hint768)).toHaveAttribute("data-closed")
      const describedBy = play.root.get(width390Locator).attrs?.[
        "aria-describedby"
      ]
      expect(describedBy).toBeDefined()
      if (describedBy !== undefined) {
        yield* play.expect(Locator.attr("id", describedBy)).toHaveText(hint390)
      }
      yield* play.blur(width390Locator)
      yield* play.expect(Locator.text(hint390)).toHaveAttribute("data-closed")
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(width768Locator)
      yield* play.expect(width768Locator).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(width390Locator).toHaveAttribute(
        "aria-pressed",
        "false"
      )
      yield* play.expect(statusLocator).toHaveText("768|side|fit|true|false")
      yield* play.click(width768Locator)
      expect(play.root.emitted).toStrictEqual([
        ImageToolbarEvents.ChangedWidth({ width: 768 })
      ])

      yield* play.click(stackLocator)
      yield* play.expect(stackLocator).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(sideLocator).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("768|stack|fit|true|false")

      yield* play.click(doubleLocator)
      yield* play.expect(doubleLocator).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(fitLocator).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("768|stack|200|true|false")
      yield* play.click(hundredLocator)
      yield* play.expect(hundredLocator).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(doubleLocator).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("768|stack|100|true|false")

      yield* play.click(marksSwitchLocator)
      yield* play.expect(marksSwitchLocator).toHaveAttribute(
        "aria-checked",
        "false"
      )
      yield* play.expect(statusLocator).toHaveText("768|stack|100|false|false")

      const { attrs } = play.root.get(marksSwitchLocator)
      const switchId = attrs?.["id"]
      expect(switchId).toBeDefined()
      if (switchId === undefined) return
      yield* play.click(Locator.attr("for", switchId))
      yield* play.expect(marksSwitchLocator).toHaveAttribute(
        "aria-checked",
        "true"
      )
      yield* play.expect(statusLocator).toHaveText("768|stack|100|true|false")

      yield* play.click(drawToggleLocator)
      yield* play.expect(drawToggleLocator).toHaveAttribute(
        "aria-pressed",
        "true"
      )
      yield* play.expect(statusLocator).toHaveText("768|stack|100|true|true")
      yield* play.click(drawToggleLocator)
      yield* play.expect(drawToggleLocator).toHaveAttribute(
        "aria-pressed",
        "false"
      )
      yield* play.expect(statusLocator).toHaveText("768|stack|100|true|false")

      yield* play.click(sliderLocator)
      yield* play.expect(statusLocator).toHaveText("768|slider|100|true|false")
      yield* play.expect(HtmlLocator.role("alert")).toHaveAttributes({
        role: "alert",
        "data-slot": "alert",
        "data-variant": "default",
        class: "review-desk-alert"
      })
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(LABELS.marksHint)
      yield* play.expect(
        Locator.text(LABELS.marksHint)
      ).toHaveAttribute("class", "review-desk-alert-description")
      yield* play.expect(marksSwitchLocator).toExist()
      yield* play.expect(drawToggleLocator).toExist()

      yield* play.click(sideLocator)
      yield* play.expect(statusLocator).toHaveText("768|side|100|true|false")
      yield* play.expect(HtmlLocator.role("alert")).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([
        ImageToolbarEvents.ChangedWidth({ width: 768 }),
        ImageToolbarEvents.ChangedView({ view: "stack" }),
        ImageToolbarEvents.ChangedSize({ size: 200 }),
        ImageToolbarEvents.ChangedSize({ size: 100 }),
        ImageToolbarEvents.ChangedMarksVisible({ visible: false }),
        ImageToolbarEvents.ChangedMarksVisible({ visible: true }),
        ImageToolbarEvents.ChangedDrawing({ drawing: true }),
        ImageToolbarEvents.ChangedDrawing({ drawing: false }),
        ImageToolbarEvents.ChangedView({ view: "slider" }),
        ImageToolbarEvents.ChangedView({ view: "side" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("delegates a narrow paired toolbar to the shared mobile toolbar", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        mobile: true,
        paired: true
      })
      const sheetTrigger = Locator.attr("data-slot", "sheet-trigger")
      const dialog = HtmlLocator.role("dialog", { name: "Képbeállítások" })
      const doneButton = HtmlLocator.role("button", { name: "Kész" })
      const cornerClose = HtmlLocator.role("button", { name: "Bezárás" })

      yield* play.expect(sheetTrigger).toExist()
      yield* play.expect(sheetTrigger).toHaveAttribute("data-variant", "outline")
      yield* play.expect(sheetTrigger).toHaveText("390Egymás mellett")
      yield* play.expect(marksSwitchLocator).toBeAbsent()
      yield* play.expect(widthGroupLocator).toBeAbsent()
      yield* play.expect(dialog).toBeAbsent()

      yield* play.click(sheetTrigger)
      yield* play.expect(dialog).toExist()
      yield* play.expect(Locator.text(LABELS.settingsHint)).toExist()
      yield* play.expect(widthGroupLocator).toExist()
      yield* play.expect(viewGroupLocator).toExist()
      yield* play.expect(sizeGroupLocator).toExist()
      yield* play.expect(width390Locator).toHaveText("390")
      yield* play.expect(fitLocator).toHaveText("Illesztés")
      yield* play.expect(Locator.inside(dialog, sliderLocator)).toExist()

      yield* play.click(width768Locator)
      yield* play.expect(statusLocator).toHaveText("768|side|fit|true|false")
      yield* play.click(stackLocator)
      yield* play.expect(statusLocator).toHaveText("768|stack|fit|true|false")
      yield* play.click(doubleLocator)
      yield* play.expect(statusLocator).toHaveText("768|stack|200|true|false")
      yield* play.expect(cornerClose).toExist()

      yield* play.click(doneButton)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(sheetTrigger).toHaveText("768Egymás alatt200%")
      yield* play.expect(sheetTrigger).toHaveAttribute("aria-expanded", "false")

      const marksButton = HtmlLocator.role("button", { name: "Jelölések" })
      const drawButton = Locator.attr("data-image-draw-toggle")
      yield* play.expect(marksButton).toExist()
      yield* play.click(marksButton)
      yield* play.expect(statusLocator).toHaveText("768|stack|200|false|false")
      yield* play.click(drawButton)
      yield* play.expect(drawButton).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(statusLocator).toHaveText("768|stack|200|false|true")
      yield* play.expect(HtmlLocator.role("button", { name: "Mégse" }))
        .toExist()

      expect(play.root.emitted).toStrictEqual([
        ImageToolbarEvents.ChangedWidth({ width: 768 }),
        ImageToolbarEvents.ChangedView({ view: "stack" }),
        ImageToolbarEvents.ChangedSize({ size: 200 }),
        ImageToolbarEvents.ChangedMarksVisible({ visible: false }),
        ImageToolbarEvents.ChangedDrawing({ drawing: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("disables width and view while a draft is open and keeps marks inert while disabled", () =>
    Effect.gen(function*() {
      const draft = yield* HtmlPlay.make(Harness, { draftOpen: true })

      yield* draft.expect(widthGroupLocator).toHaveAttribute("data-disabled")
      yield* draft.expect(viewGroupLocator).toHaveAttribute("data-disabled")
      yield* draft.expect(width768Locator).toBeDisabled()
      yield* draft.expect(stackLocator).toBeDisabled()
      yield* draft.fire(width768Locator, "click", {})
      yield* draft.fire(stackLocator, "click", {})
      yield* draft.expect(statusLocator).toHaveText("390|side|fit|true|false")
      expect(draft.root.emitted).toStrictEqual([])
      yield* draft.click(doubleLocator)
      yield* draft.expect(statusLocator).toHaveText("390|side|200|true|false")
      expect(draft.root.emitted).toStrictEqual([
        ImageToolbarEvents.ChangedSize({ size: 200 })
      ])

      const disabled = yield* HtmlPlay.make(Harness, {
        canDraw: false,
        canToggleVisible: false,
        initialVisible: false
      })

      yield* disabled.expect(marksSwitchLocator).toBeDisabled()
      yield* disabled.expect(marksSwitchLocator).toHaveAttribute(
        "aria-checked",
        "false"
      )
      yield* disabled.expect(drawToggleLocator).toBeDisabled()
      yield* disabled.expect(drawToggleLocator).toHaveAttribute(
        "aria-pressed",
        "false"
      )
      yield* disabled.expect(statusLocator).toHaveText(
        "390|side|fit|false|false"
      )
      expect(disabled.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("takes every label, hint, choice and popup position from the caller", () =>
    Effect.gen(function*() {
      const labels: ImageToolbarLabels = {
        width: "Width",
        view: "View",
        size: "Zoom",
        markTitle: "Annotations",
        drawToggle: "Draw mark",
        toggleHint: "Show or hide the marks on the picture.",
        drawHint: "Drag a frame on the picture.",
        marksHint: "Marks appear in the side views.",
        settings: "Image settings",
        settingsHint: "Changes show at once.",
        close: "Dismiss",
        done: "Apply",
        draw: "Draw",
        cancel: "Stop",
        mobileHint: "Marks need a side view."
      }
      const views: ImageToolbarViews = {
        side: { label: "Side", hint: "Side hint" },
        stack: { label: "Stack", hint: "Stack hint" },
        slider: { label: "Wipe", hint: "Wipe hint" },
        fade: { label: "Fade", hint: "Fade hint" },
        difference: { label: "Diff", hint: "Diff hint" }
      }
      const widths: Array<ImageToolbarWidthChoice> = [
        { value: 360, label: "360 px", hint: "Width 360 hint" },
        { value: 640, label: "640 px", hint: "Width 640 hint" }
      ]
      const zooms: Array<ImageToolbarZoomChoice> = [
        { value: "fit", label: "Fit", hint: "Fit hint" },
        { value: 125, label: "125%", hint: "Zoom 125 hint" }
      ]
      const play = yield* HtmlPlay.make(Harness, {
        initialWidth: 360,
        initialView: "fade",
        labels,
        views,
        widths,
        zooms,
        popup: { sideOffset: 10, alignOffset: 6 }
      })
      const width360 = HtmlLocator.role("button", { name: "360 px" })
      const width640 = HtmlLocator.role("button", { name: "640 px" })
      const fitButton = HtmlLocator.role("button", { name: "Fit" })
      const zoom125 = HtmlLocator.role("button", { name: "125%" })
      const side = HtmlLocator.role("button", { name: "Side" })
      const stack = HtmlLocator.role("button", { name: "Stack" })
      const fade = HtmlLocator.role("button", { name: "Fade" })
      const annotations = HtmlLocator.role("switch", {
        name: "Annotations"
      })
      const drawMark = HtmlLocator.role("button", { name: "Draw mark" })

      yield* play.expect(
        HtmlLocator.role("group", { name: "Width" })
      ).toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "View" }))
        .toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "Zoom" }))
        .toExist()
      yield* play.expect(width360).toHaveText("360 px")
      yield* play.expect(width360).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(fitButton).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(fade).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(annotations).toExist()
      yield* play.expect(drawMark).toExist()
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(labels.marksHint)
      for (const hint of [
        "Width 360 hint",
        "Side hint",
        "Fit hint",
        labels.toggleHint,
        labels.drawHint
      ]) {
        yield* play.expect(Locator.text(hint)).toHaveAttributes({
          role: "tooltip",
          "data-slot": "tooltip-content",
          "data-side": "top",
          "data-align": "center"
        })
      }
      yield* play.expect(Locator.text("Width 360 hint")).toHaveAttribute(
        "data-closed"
      )
      yield* play.focus(width360)
      yield* play.expect(Locator.text("Width 360 hint")).toHaveAttribute(
        "data-open"
      )
      yield* play.blur(width360)

      yield* play.click(width640)
      yield* play.expect(statusLocator).toHaveText(
        "640|fade|fit|true|false"
      )
      yield* play.click(stack)
      yield* play.expect(statusLocator).toHaveText(
        "640|stack|fit|true|false"
      )
      yield* play.click(zoom125)
      yield* play.expect(statusLocator).toHaveText(
        "640|stack|125|true|false"
      )
      yield* play.click(side)
      yield* play.expect(HtmlLocator.role("alert")).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([
        ImageToolbarEvents.ChangedWidth({ width: 640 }),
        ImageToolbarEvents.ChangedView({ view: "stack" }),
        ImageToolbarEvents.ChangedSize({ size: 125 }),
        ImageToolbarEvents.ChangedView({ view: "side" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
