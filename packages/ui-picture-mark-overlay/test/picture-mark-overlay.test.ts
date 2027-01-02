import { describe, expect, it } from "@effect/vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Effect, Layer, Schema, Stream } from "effect"
import { Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  HtmlScene,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  PictureMarkOverlay,
  PictureMarkOverlayEvents,
  PictureMarkOverlayProps
} from "../src/picture-mark-overlay.ts"

const agentMark: Marker = {
  id: "mark-1",
  n: 1,
  author: "agent",
  x: 0.125,
  y: 0.25,
  w: 0.375,
  h: 0.5,
  note: "Check contrast"
}

const userMark: Marker = {
  id: "mark-2",
  n: 2,
  author: "user",
  color: "purple",
  shape: "ellipse",
  x: 0.5,
  y: 0.5,
  w: 0.25,
  h: 0.25,
  note: "Spacing"
}

const names = [
  { id: "mark-1", name: "1. jelölés, Utána" },
  { id: "mark-2", name: "2. jelölés, Utána" }
]

const overlayProps = (
  props: PictureMarkOverlayProps
): PictureMarkOverlayProps => ({
  marks: props.marks,
  ...(props.names === undefined ? {} : { names: props.names }),
  ...(props.draft === undefined ? {} : { draft: props.draft }),
  ...(props.pen === undefined ? {} : { pen: props.pen }),
  ...(props.drawing === undefined ? {} : { drawing: props.drawing }),
  ...(props.selectedId === undefined
    ? {}
    : { selectedId: props.selectedId }),
  ...(props.selectable === undefined
    ? {}
    : { selectable: props.selectable })
})

const Harness = Html.component({
  name: "PictureMarkOverlayHarness",
  props: PictureMarkOverlayProps,
  model: Schema.Struct({ clicks: Schema.Number, finishes: Schema.Number }),
  message: PictureMarkOverlayEvents,
  events: PictureMarkOverlayEvents
}).make({
  init: () => ({ clicks: 0, finishes: 0 }),
  update: {
    SelectedMark: ($, { id }) =>
      $.evolve({ clicks: $.model.clicks + 1 }).emit(
        PictureMarkOverlayEvents.SelectedMark({ id })
      ),
    FinishedDrag: ($, { rect }) =>
      $.evolve({ finishes: $.model.finishes + 1 }).emit(
        PictureMarkOverlayEvents.FinishedDrag({ rect })
      )
  },
  view: (h, model) =>
    h.div(
      PictureMarkOverlay(h, {
        props: overlayProps(h.props),
        onEmit: {
          SelectedMark: ({ id }) =>
            PictureMarkOverlayEvents.SelectedMark({ id }),
          FinishedDrag: ({ rect }) =>
            PictureMarkOverlayEvents.FinishedDrag({ rect })
        }
      }),
      h.span
        .attr("role", "status")
        .children(`${String(model.clicks)}:${String(model.finishes)}`)
    )
})

const lostPointerCapture = Mount.makeStream(
  "PictureMarkOverlayLostPointerCapture",
  {},
  () => Stream.succeed({ pointerId: 0 })
)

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

const box = (width = 100, height = 100): Html.Rect => rectAt(0, 0, width, height)

const measuredHost = (measure: () => Html.Rect) =>
  Layer.merge(TestHost.layer(), TestHtmlHost.layer({ measure }))

const host = (rect: Html.Rect = box()) => measuredHost(() => rect)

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

const mark = Locator.className("review-desk-picture-mark-overlay-mark")
const badge = Locator.attr("data-slot", "badge")
const draft = Locator.attr("data-mark-draft")
const preview = Locator.attr("data-mark-preview")
const surface = Locator.className("review-desk-picture-mark-overlay-surface")
const status = Locator.attr("role", "status")

describe("PictureMarkOverlay", () => {
  it.effect("renders display-only marks with position, colour, shape, author badge and defaults", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(PictureMarkOverlay, {
        marks: [agentMark, userMark]
      })
      const blueMark = Locator.and(mark, Locator.attr("data-color", "blue"))
      const purpleMark = Locator.and(
        mark,
        Locator.attr("data-color", "purple")
      )

      scene
        .expect(
          Locator.className("review-desk-picture-mark-overlay")
        )
        .toExist()
        .expect(mark)
        .toHaveCount(2)
        .expect(HtmlLocator.role("button"))
        .toBeAbsent()
        .expect(blueMark)
        .toHaveAttributes({
          class: "review-desk-picture-mark-overlay-mark",
          "aria-hidden": "true",
          "data-color": "blue",
          "data-shape": "rect"
        })
        .expect(blueMark)
        .toHaveStyle({
          left: "12.5%",
          top: "25%",
          width: "37.5%",
          height: "50%"
        })
        .expect(Locator.inside(blueMark, badge))
        .toHaveAttributes({
          class: "review-desk-badge review-desk-picture-mark-overlay-badge",
          "data-slot": "badge",
          "data-variant": "default",
          "data-color": "blue"
        })
        .expect(Locator.inside(blueMark, badge))
        .toHaveText("1")
        .expect(purpleMark)
        .toHaveAttributes({
          class: "review-desk-picture-mark-overlay-mark",
          "aria-hidden": "true",
          "data-color": "purple",
          "data-shape": "ellipse"
        })
        .expect(purpleMark)
        .toHaveStyle({
          left: "50%",
          top: "50%",
          width: "25%",
          height: "25%"
        })
        .expect(Locator.inside(purpleMark, badge))
        .toHaveAttributes({
          class: "review-desk-badge review-desk-picture-mark-overlay-badge",
          "data-slot": "badge",
          "data-variant": "secondary",
          "data-color": "purple"
        })
        .expect(Locator.inside(purpleMark, badge))
        .toHaveText("2")
    }))

  it.effect("exposes selectable marks as labelled buttons with tooltips and typed selection events", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [agentMark, userMark],
        names,
        selectable: true,
        selectedId: "mark-2"
      })
      const firstButton = HtmlLocator.role("button", {
        name: "1. jelölés, Utána"
      })
      const secondButton = HtmlLocator.role("button", {
        name: "2. jelölés, Utána"
      })

      yield* play.expect(firstButton).toHaveAttributes({
        type: "button",
        class:
          "review-desk-picture-mark-overlay-mark review-desk-picture-mark-overlay-mark-button review-desk-tooltip-trigger",
        "data-color": "blue",
        "data-shape": "rect",
        "data-slot": "tooltip-trigger",
        "aria-label": "1. jelölés, Utána"
      })
      yield* play.expect(firstButton).toHaveAttribute("aria-current", false)
      yield* play.expect(firstButton).toHaveStyle({
        left: "12.5%",
        top: "25%",
        width: "37.5%",
        height: "50%"
      })
      yield* play.expect(secondButton).toHaveAttribute("aria-current", "true")
      yield* play
        .expect(Locator.inside(firstButton, badge))
        .toHaveText("1")
      yield* play.expect(Locator.text("Check contrast")).toExist()
      yield* play.expect(Locator.text("Spacing")).toExist()

      const attributes = play.root.get(firstButton).attrs
      expect(attributes?.["aria-describedby"]).toBeDefined()

      yield* play.focus(firstButton)
      yield* play.expect(firstButton).toHaveAttribute("data-popup-open")
      yield* play.blur(firstButton)
      yield* play.expect(firstButton).toHaveAttribute("data-popup-open", false)

      yield* play.click(firstButton)

      expect(play.root.emitted).toStrictEqual([
        PictureMarkOverlayEvents.SelectedMark({ id: "mark-1" })
      ])
      yield* play.expect(status).toHaveText("1:0")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("uses the number as accessible name when no localized name is supplied and hides marks from the pointer while drawing", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [agentMark],
        selectable: true,
        drawing: true
      })
      const button = HtmlLocator.role("button", { name: "1" })

      yield* play.expect(button).toExist()
      yield* play
        .expect(
          Locator.and(
            button,
            Locator.className(
              "review-desk-picture-mark-overlay-mark-drawing"
            )
          )
        )
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the draft and drawing surface only while drawing, with draft fallback pen styling", () =>
    Effect.gen(function*() {
      const hidden = yield* HtmlPlay.make(Harness, {
        marks: [],
        draft: { x: 0.25, y: 0.5, w: 0.25, h: 0.25 },
        drawing: false
      })
      yield* hidden.expect(draft).toBeAbsent()
      yield* hidden.expect(surface).toBeAbsent()

      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        draft: {
          x: 0.25,
          y: 0.5,
          w: 0.25,
          h: 0.25,
          color: "green",
          shape: "ellipse"
        },
        drawing: true
      })
      yield* play.expect(draft).toHaveAttributes({
        class: "review-desk-picture-mark-overlay-draft",
        "data-mark-draft": "",
        "aria-hidden": "true",
        "data-color": "green",
        "data-shape": "ellipse"
      })
      yield* play.expect(draft).toHaveStyle({
        left: "25%",
        top: "50%",
        width: "25%",
        height: "25%"
      })
      yield* play.expect(surface).toHaveAttributes({
        class: "review-desk-picture-mark-overlay-surface",
        "aria-hidden": "true"
      })

      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      yield* play.fire(surface, "pointermove", pointerAt(50, 50))
      yield* play.expect(preview).toHaveAttributes({
        class: "review-desk-picture-mark-overlay-preview",
        "data-mark-preview": "",
        "data-color": "green",
        "data-shape": "ellipse"
      })
      yield* play.expect(preview).toHaveStyle({
        left: "25%",
        top: "25%",
        right: "50%",
        bottom: "50%"
      })
      yield* play.fire(surface, "pointercancel", pointerAt(50, 50))
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("prefers the explicit pen and defaults a plain draft to blue rectangle", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        draft: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
        pen: { color: "yellow", shape: "rect" },
        drawing: true
      })

      yield* play.expect(draft).toHaveAttributes({
        "data-color": "blue",
        "data-shape": "rect"
      })
      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      yield* play.fire(surface, "pointermove", pointerAt(50, 50))
      yield* play.expect(preview).toHaveAttributes({
        "data-color": "yellow",
        "data-shape": "rect"
      })
      yield* play.fire(surface, "pointercancel", pointerAt(50, 50))
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("draws with the captured pointer, ignores other pointers and buttons, and reports final coordinates", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        drawing: true,
        pen: { color: "purple", shape: "ellipse" }
      })

      yield* play.fire(surface, "pointerdown", pointerAt(10, 10, 1, 2))
      yield* play.expectIgnored()
      yield* play.expect(preview).toBeAbsent()

      yield* play.fire(surface, "pointerdown", pointerAt(25, 50))
      yield* play.expect(preview).toBeAbsent()

      yield* play.fire(surface, "pointermove", pointerAt(50, 75, 2))
      yield* play.expectIgnored()
      yield* play.expect(preview).toBeAbsent()

      yield* play.fire(surface, "pointermove", pointerAt(50, 75))
      yield* play.expect(preview).toHaveStyle({
        left: "25%",
        top: "50%",
        right: "50%",
        bottom: "25%"
      })
      yield* play.expect(preview).toHaveAttributes({
        class: "review-desk-picture-mark-overlay-preview",
        "data-mark-preview": "",
        "data-color": "purple",
        "data-shape": "ellipse"
      })

      yield* play.fire(surface, "pointerdown", pointerAt(80, 80, 2))
      yield* play.expectIgnored()
      yield* play.fire(surface, "pointerup", pointerAt(80, 80, 2))
      yield* play.expectIgnored()
      yield* play.expect(preview).toExist()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.fire(surface, "pointerup", pointerAt(75, 100))

      yield* play.expect(preview).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        PictureMarkOverlayEvents.FinishedDrag({
          rect: { x: 0.25, y: 0.5, w: 0.5, h: 0.5 }
        })
      ])
      yield* play.expect(status).toHaveText("0:1")
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("keeps the drag start relative to the picture when the measured box moves during a drag", () => {
    let measured = box()
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        drawing: true
      })

      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      measured = rectAt(25, 0, 100, 100)
      yield* play.fire(surface, "pointermove", pointerAt(75, 75))
      yield* play.expect(preview).toHaveStyle({
        left: "25%",
        top: "25%",
        right: "50%",
        bottom: "25%"
      })
      yield* play.fire(surface, "pointerup", pointerAt(75, 75))

      expect(play.root.emitted).toStrictEqual([
        PictureMarkOverlayEvents.FinishedDrag({
          rect: { x: 0.25, y: 0.25, w: 0.25, h: 0.5 }
        })
      ])
      yield* play.expect(status).toHaveText("0:1")
    }).pipe(Effect.scoped, Effect.provide(measuredHost(() => measured)))
  })

  it.effect("keeps the drag start relative to the picture when the measured box resizes during a drag", () => {
    let measured = box()
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        drawing: true
      })

      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      measured = box(200, 200)
      yield* play.fire(surface, "pointermove", pointerAt(150, 150))
      yield* play.expect(preview).toHaveStyle({
        left: "25%",
        top: "25%",
        right: "25%",
        bottom: "25%"
      })
      measured = box(400, 400)
      yield* play.fire(surface, "pointerup", pointerAt(300, 300))

      expect(play.root.emitted).toStrictEqual([
        PictureMarkOverlayEvents.FinishedDrag({
          rect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
        })
      ])
      yield* play.expect(status).toHaveText("0:1")
    }).pipe(Effect.scoped, Effect.provide(measuredHost(() => measured)))
  })

  it.effect("clamps reversed and out-of-bounds drags to the picture edges", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        drawing: true
      })

      yield* play.fire(surface, "pointerdown", pointerAt(75, 75))
      yield* play.fire(surface, "pointermove", pointerAt(-10, -10))
      yield* play.expect(preview).toHaveStyle({
        left: "0%",
        top: "0%",
        right: "25%",
        bottom: "25%"
      })
      yield* play.fire(surface, "pointerup", pointerAt(-50, -50))
      expect(play.root.emitted).toStrictEqual([
        PictureMarkOverlayEvents.FinishedDrag({
          rect: { x: 0, y: 0, w: 0.75, h: 0.75 }
        })
      ])

      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      yield* play.fire(surface, "pointermove", pointerAt(200, 200))
      yield* play.expect(preview).toHaveStyle({
        left: "25%",
        top: "25%",
        right: "0%",
        bottom: "0%"
      })
      yield* play.fire(surface, "pointerup", pointerAt(300, 300))
      expect(play.root.emitted).toStrictEqual([
        PictureMarkOverlayEvents.FinishedDrag({
          rect: { x: 0, y: 0, w: 0.75, h: 0.75 }
        }),
        PictureMarkOverlayEvents.FinishedDrag({
          rect: { x: 0.25, y: 0.25, w: 0.75, h: 0.75 }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("finishes a drag below the minimum size as a null rectangle", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        drawing: true
      })

      yield* play.fire(surface, "pointerdown", pointerAt(40, 40))
      yield* play.fire(surface, "pointerup", pointerAt(41, 41))

      expect(play.root.emitted).toStrictEqual([
        PictureMarkOverlayEvents.FinishedDrag({ rect: null })
      ])
      yield* play.expect(status).toHaveText("0:1")
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("cancels the preview on pointer cancellation without finishing the drag", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        drawing: true
      })

      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      yield* play.fire(surface, "pointermove", pointerAt(50, 50))
      yield* play.expect(preview).toExist()

      yield* play.fire(surface, "pointercancel", pointerAt(50, 50, 2))
      yield* play.expectIgnored()
      yield* play.expect(preview).toExist()

      yield* play.fire(surface, "pointercancel", pointerAt(50, 50))
      yield* play.expect(preview).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.fire(surface, "pointermove", pointerAt(60, 60))
      yield* play.expectIgnored()
      yield* play.fire(surface, "pointerup", pointerAt(60, 60))
      yield* play.expectIgnored()
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("cancels an active drag when pointer capture is lost for that pointer", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        drawing: true
      })

      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      yield* play.fire(surface, "pointermove", pointerAt(50, 50))
      yield* play.expect(preview).toExist()

      yield* play.mounted(lostPointerCapture, { pointerId: 2 })
      yield* play.expect(preview).toExist()

      yield* play.mounted(lostPointerCapture, { pointerId: 1 })
      yield* play.expect(preview).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.fire(surface, "pointermove", pointerAt(60, 60))
      yield* play.expectIgnored()
      yield* play.fire(surface, "pointerup", pointerAt(60, 60))
      yield* play.expectIgnored()
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("finishes with a null rectangle when the surface has no measured size", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [],
        drawing: true
      })

      yield* play.fire(surface, "pointerdown", pointerAt(10, 10))
      yield* play.fire(surface, "pointermove", pointerAt(20, 20))
      yield* play.expect(preview).toBeAbsent()
      yield* play.fire(surface, "pointerup", pointerAt(20, 20))

      expect(play.root.emitted).toStrictEqual([
        PictureMarkOverlayEvents.FinishedDrag({ rect: null })
      ])
    }).pipe(Effect.scoped, Effect.provide(host(box(0, 0)))))

  it.effect("reset clears an active drag when drawing stops", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        marks: [agentMark],
        names,
        selectable: true,
        drawing: true
      })

      yield* play.fire(surface, "pointerdown", pointerAt(25, 25))
      yield* play.fire(surface, "pointermove", pointerAt(50, 50))
      yield* play.expect(preview).toExist()

      play.root.setProps({
        marks: [agentMark],
        names,
        selectable: true,
        drawing: false
      })
      yield* play.expect(preview).toBeAbsent()
      yield* play.expect(surface).toBeAbsent()

      play.root.setProps({
        marks: [agentMark],
        names,
        selectable: true,
        drawing: true
      })
      yield* play.expect(surface).toExist()
      yield* play.fire(surface, "pointermove", pointerAt(60, 60))
      yield* play.expectIgnored()
    }).pipe(Effect.scoped, Effect.provide(host())))
})
