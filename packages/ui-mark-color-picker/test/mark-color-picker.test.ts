import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  isMarkColor,
  MarkColor,
  MarkColorNames,
  MarkColorPicker,
  MarkColorPickerEvents
} from "../src/mark-color-picker.ts"
import type { MarkColorPickerProps } from "../src/mark-color-picker.ts"

const englishNames: MarkColorNames = {
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  purple: "Purple"
}

const hungarianNames: MarkColorNames = {
  red: "Piros",
  blue: "Kék",
  green: "Zöld",
  yellow: "Sárga",
  purple: "Lila"
}

const HarnessProps = Schema.Struct({
  initial: MarkColor,
  label: Schema.String,
  names: MarkColorNames,
  callback: Schema.optional(Schema.Boolean)
})

const Harness = Html.component({
  name: "MarkColorPickerHarness",
  props: HarnessProps,
  model: Schema.Struct({ color: MarkColor }),
  message: MarkColorPickerEvents,
  events: MarkColorPickerEvents
}).make({
  init: ($) => ({ color: $.props.initial }),
  update: {
    ChangedColor: ($, { color }) =>
      $.evolve({ color }).emit(MarkColorPickerEvents.ChangedColor({ color }))
  },
  view: (h, model) => {
    const onEmit: View.Child.Options<
      MarkColorPickerProps,
      MarkColorPickerEvents,
      MarkColorPickerEvents
    >["onEmit"] = h.props.callback === true
      ? (event: MarkColorPickerEvents) => event
      : {
        ChangedColor: ({ color }) =>
          MarkColorPickerEvents.ChangedColor({ color })
      }
    return h.div(
      MarkColorPicker(h, {
        props: {
          color: model.color,
          label: h.props.label,
          names: h.props.names
        },
        onEmit
      }),
      h.span.attr("role", "status").children(model.color)
    )
  }
})

const statusLocator = Locator.attr("role", "status")

describe("MarkColorPicker", () => {
  it.effect("renders the palette as a small outline group with labelled swatches", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        initial: "blue",
        label: "Color",
        names: englishNames
      })
      const group = HtmlLocator.role("group", { name: "Color" })
      const red = HtmlLocator.role("button", { name: "Red" })
      const blue = HtmlLocator.role("button", { name: "Blue" })
      const green = HtmlLocator.role("button", { name: "Green" })
      const swatch = Locator.className("review-desk-mark-color-picker-swatch")

      scene
        .expect(group)
        .toHaveAttributes({
          class: "review-desk-mark-color-picker review-desk-toggle-group",
          role: "group",
          "aria-label": "Color",
          "data-slot": "toggle-group",
          "data-variant": "outline",
          "data-size": "sm",
          "data-spacing": "2",
          "data-orientation": "horizontal",
          "data-multiple": false,
          "data-disabled": false,
          style: "--gap:2"
        })
        .expect(Locator.attr("data-slot", "toggle-group"))
        .toHaveCount(1)
        .expect(Locator.attr("data-slot", "toggle-group-item"))
        .toHaveCount(5)
        .expect(HtmlLocator.role("button"))
        .toHaveCount(5)
        .expect(red)
        .toHaveAttributes({
          class:
            "review-desk-mark-color-picker-item review-desk-toggle-group-item",
          type: "button",
          "aria-label": "Red",
          "aria-pressed": "false",
          "data-slot": "toggle-group-item",
          "data-variant": "outline",
          "data-size": "sm",
          "data-spacing": "2",
          tabindex: "0"
        })
        .expect(red)
        .toHaveAttribute("data-pressed", false)
        .expect(blue)
        .toHaveAttribute("aria-pressed", "true")
        .expect(blue)
        .toHaveAttribute("data-pressed")
        .expect(blue)
        .toHaveAttribute("tabindex", "-1")
        .expect(green)
        .toHaveAttribute("aria-pressed", "false")
        .expect(swatch)
        .toHaveCount(5)
        .expect(Locator.inside(red, swatch))
        .toHaveAttributes({
          class: "review-desk-mark-color-picker-swatch",
          "data-color": "red",
          "aria-hidden": "true"
        })
        .expect(Locator.inside(blue, swatch))
        .toHaveAttributes({
          "data-color": "blue",
          "aria-hidden": "true"
        })
        .expect(statusLocator)
        .toHaveText("blue")
    }))

  it.effect("keeps one color pressed and reports the chosen color", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "blue",
        label: "Color",
        names: englishNames
      })
      const blue = HtmlLocator.role("button", { name: "Blue" })
      const green = HtmlLocator.role("button", { name: "Green" })

      yield* play.expect(blue).toHaveAttribute("aria-pressed", "true")
      yield* play.click(green)
      yield* play.expect(green).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(blue).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("green")
      yield* play.click(green)
      yield* play.expect(green).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(statusLocator).toHaveText("green")

      expect(play.root.emitted).toStrictEqual([
        MarkColorPickerEvents.ChangedColor({ color: "green" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("moves focus through the palette in order with the arrow keys", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "red",
        label: "Color",
        names: englishNames
      })
      const red = HtmlLocator.role("button", { name: "Red" })
      const blue = HtmlLocator.role("button", { name: "Blue" })
      const green = HtmlLocator.role("button", { name: "Green" })
      const yellow = HtmlLocator.role("button", { name: "Yellow" })
      const purple = HtmlLocator.role("button", { name: "Purple" })

      yield* play.focus(red)
      yield* play.expect(red).toBeFocused()
      yield* play.keydown(red, "ArrowRight")
      yield* play.expect(blue).toBeFocused()
      yield* play.keydown(blue, "ArrowRight")
      yield* play.expect(green).toBeFocused()
      yield* play.keydown(green, "ArrowRight")
      yield* play.expect(yellow).toBeFocused()
      yield* play.keydown(yellow, "ArrowRight")
      yield* play.expect(purple).toBeFocused()
      yield* play.keydown(purple, "ArrowRight")
      yield* play.expect(red).toBeFocused()

      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("accepts a callback onEmit and follows new caller labels", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "red",
        label: "Color",
        names: englishNames,
        callback: true
      })

      yield* play.click(HtmlLocator.role("button", { name: "Purple" }))
      yield* play.expect(HtmlLocator.role("button", { name: "Purple" }))
        .toHaveAttribute("aria-pressed", "true")
      expect(play.root.emitted).toStrictEqual([
        MarkColorPickerEvents.ChangedColor({ color: "purple" })
      ])

      play.root.setProps({
        initial: "red",
        label: "Szín",
        names: hungarianNames,
        callback: true
      })
      yield* play.expect(HtmlLocator.role("group", { name: "Szín" })).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Lila" }))
        .toHaveAttribute("aria-pressed", "true")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("isMarkColor", () => {
  it("accepts every palette color", () => {
    for (const color of MarkColor.literals) {
      expect(isMarkColor(color)).toBe(true)
    }
  })

  it("rejects values outside the palette", () => {
    const rejected: ReadonlyArray<unknown> = [
      "",
      "Red",
      "orange",
      "pink",
      " red",
      null,
      undefined,
      0,
      1,
      true,
      false,
      {},
      { color: "red" },
      [],
      ["red"]
    ]
    for (const value of rejected) {
      expect(isMarkColor(value)).toBe(false)
    }
  })
})
