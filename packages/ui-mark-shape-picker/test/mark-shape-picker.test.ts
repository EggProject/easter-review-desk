import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  isMarkShape,
  MarkShape,
  MarkShapeNames,
  MarkShapePicker,
  MarkShapePickerEvents
} from "../src/mark-shape-picker.ts"
import type { MarkShapePickerProps } from "../src/mark-shape-picker.ts"

const englishNames: MarkShapeNames = {
  rect: "Rectangle",
  ellipse: "Circle"
}

const hungarianNames: MarkShapeNames = {
  rect: "Téglalap",
  ellipse: "Kör"
}

const HarnessProps = Schema.Struct({
  initial: MarkShape,
  label: Schema.String,
  names: MarkShapeNames,
  callback: Schema.optional(Schema.Boolean)
})

const Harness = Html.component({
  name: "MarkShapePickerHarness",
  props: HarnessProps,
  model: Schema.Struct({ shape: MarkShape }),
  message: MarkShapePickerEvents,
  events: MarkShapePickerEvents
}).make({
  init: ($) => ({ shape: $.props.initial }),
  update: {
    ChangedShape: ($, { shape }) =>
      $.evolve({ shape }).emit(MarkShapePickerEvents.ChangedShape({ shape }))
  },
  view: (h, model) => {
    const onEmit: View.Child.Options<
      MarkShapePickerProps,
      MarkShapePickerEvents,
      MarkShapePickerEvents
    >["onEmit"] = h.props.callback === true
      ? (event: MarkShapePickerEvents) => event
      : {
        ChangedShape: ({ shape }) =>
          MarkShapePickerEvents.ChangedShape({ shape })
      }
    return h.div(
      MarkShapePicker(h, {
        props: {
          shape: model.shape,
          label: h.props.label,
          names: h.props.names
        },
        onEmit
      }),
      h.span.attr("role", "status").children(model.shape)
    )
  }
})

const statusLocator = Locator.attr("role", "status")

const svgAttributes = {
  class: "lucide lucide-square",
  xmlns: "http://www.w3.org/2000/svg",
  width: "24",
  height: "24",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
}

const circleSvgAttributes = {
  ...svgAttributes,
  class: "lucide lucide-circle"
}

describe("MarkShapePicker", () => {
  it.effect("renders the shape icons as a small outline group", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        initial: "ellipse",
        label: "Shape",
        names: englishNames
      })
      const group = HtmlLocator.role("group", { name: "Shape" })
      const rect = HtmlLocator.role("button", { name: "Rectangle" })
      const ellipse = HtmlLocator.role("button", { name: "Circle" })
      const rectSvg = Locator.inside(rect, Locator.tag("svg"))
      const ellipseSvg = Locator.inside(ellipse, Locator.tag("svg"))

      scene
        .expect(group)
        .toHaveAttributes({
          class: "review-desk-mark-shape-picker review-desk-toggle-group",
          role: "group",
          "aria-label": "Shape",
          "data-slot": "toggle-group",
          "data-variant": "outline",
          "data-size": "sm",
          "data-spacing": "2",
          "data-orientation": "horizontal",
          "data-multiple": false,
          "data-disabled": false,
          style: "--gap:2"
        })
        .expect(Locator.attr("data-slot", "toggle-group-item"))
        .toHaveCount(2)
        .expect(HtmlLocator.role("button"))
        .toHaveCount(2)
        .expect(rect)
        .toHaveAttributes({
          class:
            "review-desk-mark-shape-picker-item review-desk-toggle-group-item",
          type: "button",
          "aria-label": "Rectangle",
          "aria-pressed": "false",
          "data-slot": "toggle-group-item",
          "data-variant": "outline",
          "data-size": "sm",
          "data-spacing": "2",
          tabindex: "0"
        })
        .expect(rect)
        .toHaveAttribute("data-pressed", false)
        .expect(ellipse)
        .toHaveAttribute("aria-pressed", "true")
        .expect(ellipse)
        .toHaveAttribute("data-pressed")
        .expect(ellipse)
        .toHaveAttribute("tabindex", "-1")
        .expect(rectSvg)
        .toHaveAttributes(svgAttributes)
        .expect(Locator.inside(rect, Locator.tag("rect")))
        .toHaveAttributes({
          width: "18",
          height: "18",
          x: "3",
          y: "3",
          rx: "2"
        })
        .expect(Locator.inside(rect, Locator.tag("circle")))
        .toBeAbsent()
        .expect(ellipseSvg)
        .toHaveAttributes(circleSvgAttributes)
        .expect(Locator.inside(ellipse, Locator.tag("circle")))
        .toHaveAttributes({
          cx: "12",
          cy: "12",
          r: "10"
        })
        .expect(Locator.inside(ellipse, Locator.tag("rect")))
        .toBeAbsent()
        .expect(statusLocator)
        .toHaveText("ellipse")
    }))

  it.effect("keeps one shape pressed and reports the chosen shape", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "rect",
        label: "Shape",
        names: englishNames
      })
      const rect = HtmlLocator.role("button", { name: "Rectangle" })
      const ellipse = HtmlLocator.role("button", { name: "Circle" })

      yield* play.expect(rect).toHaveAttribute("aria-pressed", "true")
      yield* play.click(ellipse)
      yield* play.expect(ellipse).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(rect).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("ellipse")
      yield* play.click(ellipse)
      yield* play.expect(ellipse).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(statusLocator).toHaveText("ellipse")

      expect(play.root.emitted).toStrictEqual([
        MarkShapePickerEvents.ChangedShape({ shape: "ellipse" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("moves focus between the shapes in order with the arrow keys", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "rect",
        label: "Shape",
        names: englishNames
      })
      const rect = HtmlLocator.role("button", { name: "Rectangle" })
      const ellipse = HtmlLocator.role("button", { name: "Circle" })

      yield* play.focus(rect)
      yield* play.expect(rect).toBeFocused()
      yield* play.keydown(rect, "ArrowRight")
      yield* play.expect(ellipse).toBeFocused()
      yield* play.keydown(ellipse, "ArrowRight")
      yield* play.expect(rect).toBeFocused()

      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("accepts a callback onEmit and follows new caller labels", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "rect",
        label: "Shape",
        names: englishNames,
        callback: true
      })

      yield* play.click(HtmlLocator.role("button", { name: "Circle" }))
      yield* play.expect(HtmlLocator.role("button", { name: "Circle" }))
        .toHaveAttribute("aria-pressed", "true")
      expect(play.root.emitted).toStrictEqual([
        MarkShapePickerEvents.ChangedShape({ shape: "ellipse" })
      ])

      play.root.setProps({
        initial: "rect",
        label: "Alak",
        names: hungarianNames,
        callback: true
      })
      yield* play.expect(HtmlLocator.role("group", { name: "Alak" })).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Kör" }))
        .toHaveAttribute("aria-pressed", "true")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("isMarkShape", () => {
  it("accepts every shape", () => {
    for (const shape of MarkShape.literals) {
      expect(isMarkShape(shape)).toBe(true)
    }
  })

  it("rejects values outside the shapes", () => {
    const rejected: ReadonlyArray<unknown> = [
      "",
      "Rect",
      "rectangle",
      "circle",
      "rect ",
      null,
      undefined,
      0,
      1,
      true,
      false,
      {},
      { shape: "rect" },
      [],
      ["rect"]
    ]
    for (const value of rejected) {
      expect(isMarkShape(value)).toBe(false)
    }
  })
})
