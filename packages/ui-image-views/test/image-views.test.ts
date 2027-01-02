import { describe, expect, it } from "@effect/vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Side, Shot } from "@easter-review-desk/domain-schemas/media"
import { Effect, Layer, Schema } from "effect"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  HtmlScene,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  ImageViews,
  ImageViewsEvents,
  ImageViewsProps,
  type ImageSize,
  type ImageView,
  type ImageViewsComparison,
  type ImageViewsLabels,
  type ImageViewsMarks
} from "../src/image-views.ts"

const shot = (
  id: string,
  width: number,
  measuredWidth = width,
  height = 800
): Shot => ({
  id,
  src: "https://example.test/shots/" + id + ".png",
  width,
  measuredWidth,
  height,
  capturedAt: "2027-01-01T00:00:00.000Z",
  commit: "abc1234"
})

const side = (
  id: "a" | "b",
  label: string,
  shots: ReadonlyArray<Shot>
): Side => ({ id, label, shots })

const implementation = side("a", "Megvalósítás", [
  shot("impl-390", 390, 390, 800),
  shot("impl-768", 768, 768, 1600)
])

const design = side("b", "Terv", [
  shot("design-390", 390, 390, 800),
  shot("design-768", 768, 768, 1600)
])

const wideA = side("a", "Előtte", [shot("wide-a", 390, 800, 600)])

const wideB = side("b", "Utána", [shot("wide-b", 390, 400, 600)])

const agentMark: Marker = {
  id: "mark-1",
  n: 1,
  author: "agent",
  sideId: "a",
  width: 390,
  x: 0.125,
  y: 0.25,
  w: 0.375,
  h: 0.5,
  note: "Ellenőrizd a kontrasztot"
}

const userMark: Marker = {
  id: "mark-2",
  n: 2,
  author: "user",
  color: "purple",
  shape: "ellipse",
  sideId: "b",
  width: 390,
  x: 0.5,
  y: 0.5,
  w: 0.25,
  h: 0.25,
  note: "Ritmus"
}

const MARK_NAMES = [
  { id: "mark-1", name: "1. jelölés, Megvalósítás" },
  { id: "mark-2", name: "2. jelölés, Terv" }
]

const LABELS: ImageViewsLabels = {
  missing: "Hiányzó kép",
  compare: "Előtte és Utána összehasonlítása",
  fadeAmount: "Áttűnés mértéke",
  explainDifference: "A fekete rész egyezik, a világos eltér.",
  heightMismatch: "A két kép magassága eltér."
}

const COMPARISON: ImageViewsComparison = {
  defaultValue: 50,
  step: 1,
  interaction: "drag",
  orientation: "horizontal"
}

const DEFAULT_MARKS: ImageViewsMarks = {
  visible: true,
  drawing: false,
  canDraw: true,
  draft: null,
  bySide: { a: [agentMark], b: [userMark] }
}

interface PropOptions {
  readonly sides?: ReadonlyArray<Side>
  readonly width?: number
  readonly view?: ImageView
  readonly size?: ImageSize
  readonly marks?: ImageViewsMarks
  readonly labels?: ImageViewsLabels
  readonly markNames?: ImageViewsProps["markNames"]
  readonly comparison?: ImageViewsComparison
  readonly opacityPct?: number
}

const makeProps = (options: PropOptions = {}): ImageViewsProps => {
  const props: ImageViewsProps = {
    sides: options.sides ?? [implementation, design],
    width: options.width ?? 390,
    view: options.view ?? "side",
    size: options.size ?? "fit",
    marks: options.marks ?? DEFAULT_MARKS,
    labels: options.labels ?? LABELS,
    comparison: options.comparison ?? COMPARISON,
    opacityPct: options.opacityPct ?? 50
  }
  return options.markNames === undefined
    ? props
    : { ...props, markNames: options.markNames }
}

const Harness = Html.component({
  name: "ImageViewsHarness",
  props: ImageViewsProps,
  model: Schema.Struct({ selections: Schema.Number, drags: Schema.Number }),
  message: ImageViewsEvents,
  events: ImageViewsEvents
}).make({
  init: () => ({ selections: 0, drags: 0 }),
  update: {
    SelectedMark: ($, { id }) =>
      $.evolve({ selections: $.model.selections + 1 }).emit(
        ImageViewsEvents.SelectedMark({ id })
      ),
    FinishedDrag: ($, { sideId, rect }) =>
      $.evolve({ drags: $.model.drags + 1 }).emit(
        ImageViewsEvents.FinishedDrag({ sideId, rect })
      )
  },
  view: (h, model) =>
    h.div(
      ImageViews(h, {
        props: h.props,
        onEmit: {
          SelectedMark: ({ id }) => ImageViewsEvents.SelectedMark({ id }),
          FinishedDrag: ({ sideId, rect }) =>
            ImageViewsEvents.FinishedDrag({ sideId, rect })
        }
      }),
      h.span
        .attr("role", "status")
        .children(
          `${String(model.selections)}:${String(model.drags)}`
        )
    )
})

const rectAt = (
  left: number,
  top: number,
  width: number,
  height: number
): Html.Rect => ({
  x: left,
  y: top,
  width,
  height,
  top,
  right: left + width,
  bottom: top + height,
  left
})

const host = (rect: Html.Rect = rectAt(0, 0, 100, 100)) =>
  Layer.merge(
    TestHost.layer(),
    TestHtmlHost.layer({ measure: () => rect })
  )

const pointerAt = (
  x: number,
  y: number,
  pointerId = 1,
  button = 0
): Html.PointerPayload => ({
  button,
  x,
  y,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId,
  pointerType: "mouse"
})

const rootLocator = Locator.testId("image-views")
const sideBySideLocator = Locator.testId("image-side-by-side")
const statusLocator = Locator.attr("role", "status")
const fittedA = Locator.and(
  Locator.attr("data-side", "a"),
  Locator.className("review-desk-image-views-side-fitted")
)
const fittedB = Locator.and(
  Locator.attr("data-side", "b"),
  Locator.className("review-desk-image-views-side-fitted")
)
const layerA = Locator.and(
  Locator.testId("image-layer"),
  Locator.attr("data-side", "a")
)
const layerB = Locator.and(
  Locator.testId("image-layer"),
  Locator.attr("data-side", "b")
)

describe("ImageViews", () => {
  it.effect("names the active view on the root element", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        ImageViews,
        makeProps({ view: "stack" })
      )

      scene.expect(rootLocator).toHaveAttributes({
        class: "review-desk-image-views",
        "data-testid": "image-views",
        "data-view": "stack"
      })
    }))
  it.effect("renders the side layout with fitted pictures, marks and scroll slots", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        ImageViews,
        makeProps({
          markNames: MARK_NAMES,
          marks: { ...DEFAULT_MARKS, selectedId: "mark-2" }
        })
      )
      const markOne = HtmlLocator.role("button", {
        name: "1. jelölés, Megvalósítás"
      })
      const markTwo = HtmlLocator.role("button", {
        name: "2. jelölés, Terv"
      })

      yield* play.expect(rootLocator).toHaveAttributes({
        class: "review-desk-image-views",
        "data-testid": "image-views",
        "data-view": "side"
      })
      yield* play
        .expect(
          Locator.inside(
            rootLocator,
            Locator.attr("data-slot", "scroll-area-viewport")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            rootLocator,
            Locator.and(
              Locator.attr("data-slot", "scroll-area-scrollbar"),
              Locator.attr("data-orientation", "horizontal")
            )
          )
        )
        .toExist()
      yield* play.expect(sideBySideLocator).toHaveAttributes({
        class: "review-desk-image-views-side-by-side",
        "data-testid": "image-side-by-side"
      })
      yield* play.expect(fittedA).toHaveCount(1)
      yield* play.expect(fittedB).toHaveCount(1)
      yield* play.expect(fittedA).toHaveStyle({ flex: "0 1 390px" })
      yield* play
        .expect(Locator.inside(fittedA, Locator.tag("p")))
        .toHaveText("Megvalósítás")
      yield* play
        .expect(Locator.inside(fittedB, Locator.tag("p")))
        .toHaveText("Terv")
      yield* play
        .expect(Locator.inside(fittedA, Locator.testId("image-shot-frame")))
        .toHaveStyle({ width: "100%", maxWidth: "390px" })
      yield* play
        .expect(Locator.inside(fittedB, Locator.testId("image-shot-frame")))
        .toHaveStyle({ width: "100%", maxWidth: "390px" })
      yield* play
        .expect(Locator.inside(fittedA, Locator.testId("image-shot")))
        .toHaveAttributes({
          draggable: "false",
          "data-testid": "image-shot",
          "data-side": "a",
          src: "https://example.test/shots/impl-390.png",
          alt: "Megvalósítás",
          width: "390",
          height: "800",
          class: "review-desk-image-views-image"
        })
      yield* play
        .expect(Locator.inside(fittedB, Locator.testId("image-shot")))
        .toHaveAttributes({
          draggable: "false",
          "data-testid": "image-shot",
          "data-side": "b",
          src: "https://example.test/shots/design-390.png",
          alt: "Terv",
          width: "390",
          height: "800",
          class: "review-desk-image-views-image"
        })
      yield* play.expect(markOne).toHaveAttributes({
        type: "button",
        "data-color": "blue",
        "data-shape": "rect",
        "aria-label": "1. jelölés, Megvalósítás"
      })
      yield* play.expect(markOne).toHaveText("1")
      yield* play.expect(markTwo).toHaveAttributes({
        type: "button",
        "data-color": "purple",
        "data-shape": "ellipse",
        "aria-label": "2. jelölés, Terv",
        "aria-current": "true"
      })
      yield* play.expect(Locator.inside(fittedB, markTwo)).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("stacks the pictures and scales them by size and selected width", () =>
    Effect.gen(function*() {
      const stacked = yield* HtmlPlay.make(
        ImageViews,
        makeProps({ view: "stack", markNames: MARK_NAMES })
      )

      yield* stacked.expect(rootLocator).toHaveAttribute(
        "data-view",
        "stack"
      )
      yield* stacked.expect(sideBySideLocator).toHaveAttributes({
        class:
          "review-desk-image-views-side-by-side review-desk-image-views-stacked",
        "data-testid": "image-side-by-side"
      })
      const stackedA = Locator.and(
        Locator.attr("data-side", "a"),
        Locator.className("review-desk-image-views-side-stacked")
      )
      yield* stacked.expect(stackedA).toHaveAttributes({
        class:
          "review-desk-image-views-side-shrink review-desk-image-views-side-stacked"
      })
      yield* stacked.expect(stackedA).toHaveAttribute("style", false)

      const doubled = yield* HtmlPlay.make(
        ImageViews,
        makeProps({ size: 200, markNames: MARK_NAMES })
      )
      const shrinkA = Locator.and(
        Locator.attr("data-side", "a"),
        Locator.className("review-desk-image-views-side-shrink")
      )
      yield* doubled.expect(rootLocator).toHaveAttribute("data-view", "side")
      yield* doubled.expect(shrinkA).toHaveStyle({ width: "780px" })
      yield* doubled
        .expect(Locator.inside(shrinkA, Locator.testId("image-shot-frame")))
        .toHaveStyle({ width: "780px" })

      const wide = yield* HtmlPlay.make(
        ImageViews,
        makeProps({ width: 768, markNames: MARK_NAMES })
      )
      yield* wide.expect(fittedA).toHaveStyle({ flex: "0 1 768px" })
      yield* wide
        .expect(Locator.inside(fittedA, Locator.testId("image-shot-frame")))
        .toHaveStyle({ width: "100%", maxWidth: "768px" })
      yield* wide
        .expect(Locator.inside(fittedA, Locator.testId("image-shot")))
        .toHaveAttributes({
          src: "https://example.test/shots/impl-768.png",
          width: "768",
          height: "1600"
        })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the missing picture placeholder for absent shots and single pictures", () =>
    Effect.gen(function*() {
      const pairedMissing = yield* HtmlPlay.make(
        ImageViews,
        makeProps({
          sides: [implementation, side("b", "Terv", [])],
          markNames: MARK_NAMES
        })
      )

      yield* pairedMissing
        .expect(Locator.testId("image-shot"))
        .toHaveCount(1)
      yield* pairedMissing
        .expect(Locator.inside(fittedB, Locator.testId("image-shot")))
        .toBeAbsent()
      yield* pairedMissing
        .expect(
          Locator.inside(
            fittedB,
            Locator.attr("data-slot", "empty-title")
          )
        )
        .toHaveText(LABELS.missing)

      const skipped = yield* HtmlPlay.make(
        ImageViews,
        makeProps({
          sides: [implementation, side("b", "Terv", [])],
          view: "fade",
          markNames: MARK_NAMES
        })
      )

      yield* skipped
        .expect(Locator.testId("image-comparison"))
        .toBeAbsent()
      yield* skipped.expect(sideBySideLocator).toBeAbsent()
      yield* skipped
        .expect(Locator.attr("data-slot", "empty-title"))
        .toHaveText(LABELS.missing)

      const empty = yield* HtmlPlay.make(
        ImageViews,
        makeProps({ sides: [], markNames: MARK_NAMES })
      )

      yield* empty.expect(sideBySideLocator).toExist()
      yield* empty.expect(Locator.testId("image-shot")).toHaveCount(0)
      yield* empty
        .expect(Locator.attr("data-slot", "empty-title"))
        .toBeAbsent()

      const emptyComparison = yield* HtmlPlay.make(
        ImageViews,
        makeProps({ sides: [], view: "fade", markNames: MARK_NAMES })
      )

      yield* emptyComparison.expect(sideBySideLocator).toBeAbsent()
      yield* emptyComparison
        .expect(Locator.attr("data-slot", "empty-title"))
        .toHaveText(LABELS.missing)

      const single = yield* HtmlPlay.make(
        ImageViews,
        makeProps({
          sides: [design],
          view: "fade",
          markNames: MARK_NAMES
        })
      )

      yield* single.expect(sideBySideLocator).toExist()
      yield* single.expect(Locator.testId("image-comparison")).toBeAbsent()
      yield* single.expect(Locator.testId("image-shot")).toHaveCount(1)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("selects marks and finishes drags on the picture with typed events", () =>
    Effect.gen(function*() {
      const selection = yield* HtmlPlay.make(
        Harness,
        makeProps({
          marks: { ...DEFAULT_MARKS, selectedId: "mark-2" },
          markNames: MARK_NAMES
        })
      )
      const markOne = HtmlLocator.role("button", {
        name: "1. jelölés, Megvalósítás"
      })
      const markTwo = HtmlLocator.role("button", {
        name: "2. jelölés, Terv"
      })

      yield* selection.expect(markTwo).toHaveAttribute(
        "aria-current",
        "true"
      )
      yield* selection.expect(markOne).toHaveAttribute(
        "aria-current",
        false
      )
      yield* selection.expect(statusLocator).toHaveText("0:0")
      yield* selection.click(markOne)
      yield* selection.expect(statusLocator).toHaveText("1:0")
      expect(selection.root.emitted).toStrictEqual([
        ImageViewsEvents.SelectedMark({ id: "mark-1" })
      ])

      const drawing = yield* HtmlPlay.make(
        Harness,
        makeProps({
          marks: {
            ...DEFAULT_MARKS,
            drawing: true,
            draft: {
              x: 0.1,
              y: 0.1,
              w: 0.2,
              h: 0.2,
              sideId: "b",
              note: "Piszkozat",
              color: "green",
              shape: "ellipse"
            }
          },
          markNames: MARK_NAMES
        })
      )
      const draftB = Locator.inside(
        fittedB,
        Locator.attr("data-mark-draft")
      )
      const surfaceB = Locator.inside(
        fittedB,
        Locator.className("review-desk-picture-mark-overlay-surface")
      )

      yield* drawing.expect(draftB).toHaveAttributes({
        "data-mark-draft": "",
        "aria-hidden": "true",
        "data-color": "green",
        "data-shape": "ellipse"
      })
      yield* drawing
        .expect(Locator.inside(fittedA, Locator.attr("data-mark-draft")))
        .toBeAbsent()
      yield* drawing.expect(surfaceB).toExist()
      yield* drawing.fire(surfaceB, "pointerdown", pointerAt(25, 25, 1, 2))
      yield* drawing.expectIgnored()
      yield* drawing.expect(Locator.attr("data-mark-preview")).toBeAbsent()
      yield* drawing.fire(surfaceB, "pointerdown", pointerAt(25, 25))
      yield* drawing.fire(surfaceB, "pointermove", pointerAt(50, 50))
      yield* drawing.expect(Locator.attr("data-mark-preview")).toHaveAttributes({
        "data-mark-preview": "",
        "data-color": "green",
        "data-shape": "ellipse"
      })
      yield* drawing.fire(surfaceB, "pointerup", pointerAt(75, 75))
      yield* drawing.expect(Locator.attr("data-mark-preview")).toBeAbsent()
      yield* drawing.expect(statusLocator).toHaveText("0:1")
      expect(drawing.root.emitted).toStrictEqual([
        ImageViewsEvents.FinishedDrag({
          sideId: "b",
          rect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("hides marks and keeps the drawing surface off when marks or drawing are unavailable", () =>
    Effect.gen(function*() {
      const hidden = yield* HtmlPlay.make(
        ImageViews,
        makeProps({
          marks: {
            ...DEFAULT_MARKS,
            visible: false,
            drawing: true,
            canDraw: false,
            draft: {
              x: 0.2,
              y: 0.2,
              w: 0.3,
              h: 0.3,
              sideId: "a",
              note: "Elrejtett",
              color: "green",
              shape: "rect"
            }
          },
          markNames: MARK_NAMES
        })
      )

      yield* hidden
        .expect(
          HtmlLocator.role("button", {
            name: "1. jelölés, Megvalósítás"
          })
        )
        .toBeAbsent()
      yield* hidden
        .expect(Locator.attr("data-mark-draft"))
        .toBeAbsent()
      yield* hidden
        .expect(
          Locator.className("review-desk-picture-mark-overlay-surface")
        )
        .toBeAbsent()

      const numbers = yield* HtmlPlay.make(
        ImageViews,
        makeProps({ markNames: [] })
      )

      yield* numbers
        .expect(HtmlLocator.role("button", { name: "1" }))
        .toExist()
      yield* numbers
        .expect(HtmlLocator.role("button", { name: "2" }))
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("renders the drag comparison and moves it by keyboard and pointer", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        makeProps({
          sides: [wideA, wideB],
          view: "slider",
          markNames: MARK_NAMES
        })
      )
      const comparisonStage = Locator.testId("image-drag-comparison")
      const slider = HtmlLocator.role("slider", { name: LABELS.compare })
      const beforeLayer = Locator.attr("data-slot", "compare-slider-before")
      const afterLayer = Locator.attr("data-slot", "compare-slider-after")

      yield* play.expect(comparisonStage).toHaveStyle({
        width: "100%",
        maxWidth: "800px",
        aspectRatio: "800 / 600"
      })
      yield* play.expect(slider).toHaveAttributes({
        role: "slider",
        "aria-label": LABELS.compare,
        "aria-valuemin": "0",
        "aria-valuemax": "100",
        "aria-valuenow": "50",
        "aria-orientation": "horizontal",
        tabindex: "0",
        "data-slot": "compare-slider"
      })
      yield* play.expect(Locator.inside(afterLayer, layerA)).toHaveAttributes({
        src: "https://example.test/shots/wide-a.png",
        alt: "Előtte",
        draggable: "false",
        "data-testid": "image-layer",
        "data-side": "a",
        class: "review-desk-image-views-layer"
      })
      yield* play.expect(Locator.inside(afterLayer, layerA)).toHaveStyle({
        width: "100%"
      })
      yield* play.expect(Locator.inside(beforeLayer, layerB)).toHaveAttributes({
        src: "https://example.test/shots/wide-b.png",
        alt: "Utána",
        draggable: "false",
        "data-testid": "image-layer",
        "data-side": "b",
        class: "review-desk-image-views-layer"
      })
      yield* play.expect(Locator.inside(beforeLayer, layerB)).toHaveStyle({
        width: "50%"
      })
      const beforeLabel = Locator.and(
        Locator.attr("data-slot", "compare-slider-label"),
        Locator.attr("data-side", "before")
      )
      const afterLabel = Locator.and(
        Locator.attr("data-slot", "compare-slider-label"),
        Locator.attr("data-side", "after")
      )
      yield* play.expect(beforeLabel).toHaveText("Előtte")
      yield* play.expect(afterLabel).toHaveText("Utána")

      yield* play.keydown(slider, "ArrowRight")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "51")
      yield* play.keydown(slider, "End")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "100")
      yield* play.keydown(slider, "Enter")
      yield* play.expectIgnored()
      yield* play.keydown(slider, "Home")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "0")
      yield* play.fire(slider, "pointerdown", pointerAt(100, 50))
      yield* play.fire(slider, "pointermove", pointerAt(150, 50))
      yield* play.fire(slider, "pointerup", pointerAt(150, 50))
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "75")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(
      Effect.scoped,
      Effect.provide(host(rectAt(0, 0, 200, 100)))
    ))

  it.effect("renders the fade slider and scales both layers to its endpoints", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        makeProps({
          sides: [wideA, wideB],
          view: "fade",
          markNames: MARK_NAMES
        })
      )
      const comparisonRoot = Locator.testId("image-comparison")
      const fadeRow = Locator.className("review-desk-image-views-fade-row")
      const sliderRoot = Locator.and(
        Locator.attr("data-slot", "slider"),
        Locator.className("review-desk-image-views-fade-slider")
      )
      const slider = HtmlLocator.role("slider", {
        name: LABELS.fadeAmount
      })

      yield* play.expect(comparisonRoot).toExist()
      yield* play.expect(Locator.testId("image-difference")).toBeAbsent()
      yield* play.expect(fadeRow).toHaveAttributes({
        class: "review-desk-image-views-fade-row"
      })
      yield* play
        .expect(Locator.inside(fadeRow, Locator.text("Előtte")))
        .toExist()
      yield* play
        .expect(Locator.inside(fadeRow, Locator.text("Utána")))
        .toExist()
      yield* play.expect(sliderRoot).toHaveAttributes({
        "data-slot": "slider",
        class:
          "review-desk-image-views-fade-slider review-desk-slider",
        role: "group",
        "aria-label": LABELS.fadeAmount,
        "data-orientation": "horizontal"
      })
      yield* play.expect(slider).toHaveAttributes({
        type: "range",
        min: "0",
        max: "100",
        step: "1",
        "aria-valuenow": "50",
        "aria-label": LABELS.fadeAmount
      })
      yield* play.expect(layerA).toHaveStyle({
        width: "100%",
        opacity: "1"
      })
      yield* play.expect(layerB).toHaveStyle({
        width: "50%",
        opacity: "0.5"
      })

      yield* play.keydown(slider, "End")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "100")
      yield* play.expect(layerA).toHaveStyle({ opacity: "0" })
      yield* play.expect(layerB).toHaveStyle({ opacity: "1" })

      yield* play.keydown(slider, "Home")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "0")
      yield* play.expect(layerA).toHaveStyle({ opacity: "1" })
      yield* play.expect(layerB).toHaveStyle({ opacity: "0" })
      expect(play.root.emitted).toStrictEqual([])

      const quarter = yield* HtmlPlay.make(
        ImageViews,
        makeProps({
          sides: [wideA, wideB],
          view: "fade",
          opacityPct: 25,
          markNames: MARK_NAMES
        })
      )

      yield* quarter.expect(layerB).toHaveStyle({ opacity: "0.25" })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("retains opacity in difference mode and resets it when the comparison remounts", () =>
    Effect.gen(function*() {
      const fade = makeProps({ sides: [wideA, wideB], view: "fade", opacityPct: 25 })
      const play = yield* HtmlPlay.make(ImageViews, fade)
      const slider = HtmlLocator.role("slider", { name: LABELS.fadeAmount })
      yield* play.keydown(slider, "Home")
      play.root.setProps({ ...fade, view: "difference" })
      yield* play.expect(Locator.testId("image-difference")).toExist()
      play.root.setProps(fade)
      yield* play.expect(layerB).toHaveStyle({ opacity: "0" })
      for (const other of [
        makeProps({ view: "side" }),
        makeProps({ view: "stack" }),
        makeProps({ view: "slider" }),
        makeProps({ sides: [implementation, wideB], view: "fade", width: 768 })
      ]) {
        yield* play.keydown(slider, "Home")
        play.root.setProps(other)
        yield* play.expect(Locator.testId("image-comparison")).toBeAbsent()
        play.root.setProps(fade)
        yield* play.expect(layerB).toHaveStyle({ opacity: "0.25" })
      }
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("renders the difference blend, explanation, height mismatch and unmatched strip", () =>
    Effect.gen(function*() {
      const stripSides = [
        side("a", "Előtte", [shot("strip-a", 390, 800, 800)]),
        side("b", "Utána", [shot("strip-b", 390, 1000, 800)])
      ]
      const strip = yield* HtmlPlay.make(
        ImageViews,
        makeProps({
          sides: stripSides,
          view: "difference",
          markNames: MARK_NAMES
        })
      )
      const comparisonRoot = Locator.testId("image-comparison")
      const stage = Locator.testId("image-difference")

      yield* strip.expect(stage).toHaveAttributes({
        class: "review-desk-image-views-stage",
        "data-testid": "image-difference"
      })
      yield* strip.expect(stage).toHaveStyle({
        width: "100%",
        maxWidth: "1000px",
        aspectRatio: "1000 / 800"
      })
      yield* strip
        .expect(
          Locator.inside(
            comparisonRoot,
            Locator.text(LABELS.explainDifference)
          )
        )
        .toHaveText(LABELS.explainDifference)
      yield* strip
        .expect(Locator.text(LABELS.heightMismatch))
        .toBeAbsent()
      yield* strip.expect(layerA).toHaveStyle({ width: "80%" })
      yield* strip.expect(layerB).toHaveStyle({
        width: "100%",
        mixBlendMode: "difference"
      })
      const unmatchedStrip = Locator.testId("image-difference-strip")
      yield* strip.expect(unmatchedStrip).toHaveAttributes({
        class: "review-desk-image-views-difference-strip",
        "data-testid": "image-difference-strip",
        "aria-hidden": "true"
      })
      yield* strip.expect(unmatchedStrip).toHaveStyle({
        left: "80%",
        width: "20%",
        height: "100%"
      })

      const heightSides = [
        side("a", "Előtte", [shot("height-a", 390, 800, 600)]),
        side("b", "Utána", [shot("height-b", 390, 800, 700)])
      ]
      const heights = yield* HtmlPlay.make(
        ImageViews,
        makeProps({
          sides: heightSides,
          view: "difference",
          markNames: MARK_NAMES
        })
      )

      yield* heights.expect(unmatchedStrip).toBeAbsent()
      yield* heights
        .expect(Locator.text(LABELS.heightMismatch))
        .toHaveText(LABELS.heightMismatch)
      yield* heights.expect(stage).toHaveStyle({
        width: "100%",
        maxWidth: "800px",
        aspectRatio: "800 / 700"
      })
      yield* heights.expect(layerA).toHaveStyle({ width: "100%" })
      yield* heights.expect(layerB).toHaveStyle({
        width: "100%",
        mixBlendMode: "difference"
      })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
