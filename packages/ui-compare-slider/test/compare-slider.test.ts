import { describe, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene, TestHtmlHost } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { CompareSlider } from "../src/compare-slider.ts"

const slider = HtmlLocator.role("slider", { name: "Comparison" })
const beforeLayer = Locator.attr("data-slot", "compare-slider-before")
const afterLayer = Locator.attr("data-slot", "compare-slider-after")
const handle = Locator.attr("data-slot", "compare-slider-handle")

const pointerAt = (x: number, y: number, pointerId = 1): Html.PointerPayload => ({
  button: 0, x, y, shift: false, ctrl: false, alt: false, meta: false, pointerId, pointerType: "mouse",
})

const ParentMessage = UiSchema.TaggedEnum({ Changed: { value: Schema.Number }, Reset: {} })

const Parent = Html.component({
  name: "ComparisonParent",
  props: Schema.Struct({
    orientation: Schema.optional(Schema.Literals(["horizontal", "vertical"])),
    interaction: Schema.optional(Schema.Literals(["drag", "hover"])),
    step: Schema.optional(Schema.Number),
    defaultValue: Schema.optional(Schema.Number),
    fixed: Schema.optional(Schema.Number),
    controlled: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({ value: Schema.Number, changes: Schema.Number }),
  message: ParentMessage,
}).make({
  init: () => ({ value: 50, changes: 0 }),
  update: {
    Changed: ($, { value }) => $.evolve({ value, changes: $.model.changes + 1 }),
    Reset: ($) => $.evolve({ value: 50 }),
  },
  view: (h, model) => h.div(
    CompareSlider(h, {
      props: {
        label: "Comparison",
        value: h.props.controlled ? model.value : h.props.fixed,
        defaultValue: h.props.defaultValue,
        step: h.props.step,
        orientation: h.props.orientation,
        interaction: h.props.interaction,
      },
      onEmit: { ValueChanged: ({ value }) => ParentMessage.Changed({ value }) },
      slots: {
        before: h.img.attrs({ src: "/old.png", alt: "Old" }),
        after: h.img.attrs({ src: "/new.png", alt: "New" }),
        handle: h.button.on("click", ParentMessage.Reset()).children("Reset"),
      },
    }),
    h.output.class("comparison-state").children(String(model.value) + ":" + String(model.changes)),
  ),
})

const host = (width = 200) => Layer.merge(TestHost.layer(), TestHtmlHost.layer({
  measure: () => ({ x: 0, y: 20, width, height: 100, top: 20, right: width, bottom: 120, left: 0 }),
}))

describe("CompareSlider", () => {
  it.effect("exposes the comparison name, bounds, layers, labels and supplied slots", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(CompareSlider, {
        label: "Comparison", beforeLabel: "Before", afterLabel: "After", class: "example",
        style: "width:100%;aspect-ratio:4/3",
      }, {
        slots: h => ({
          before: h.img.attrs({ src: "/before.png", alt: "Before image" }),
          after: h.img.attrs({ src: "/after.png", alt: "After image" }),
          handle: h.span.class("handle-extra").children("Drag here"),
        }),
      })
      scene.expect(slider).toHaveAttributes({
        class: "review-desk-compare-slider example", tabindex: "0", "aria-valuemin": "0",
        "aria-valuemax": "100", "aria-valuenow": "50", "aria-orientation": "horizontal",
        style: "width:100%;aspect-ratio:4/3",
      })
        .expect(beforeLayer).toHaveStyle({ clipPath: "inset(0 0 0 50%)" })
        .expect(afterLayer).toHaveStyle({ clipPath: "inset(0 50% 0 0)" })
        .expect(Locator.inside(beforeLayer, Locator.attr("src", "/before.png"))).toExist()
        .expect(Locator.inside(afterLayer, Locator.attr("src", "/after.png"))).toExist()
        .expect(Locator.attr("data-side", "before")).toHaveText("Before")
        .expect(Locator.attr("data-side", "after")).toHaveText("After")
        .expect(Locator.inside(handle, Locator.className("handle-extra"))).toHaveText("Drag here")
        .expect(Locator.inside(handle, Locator.attr("d", "m15 18-6-6 6-6"))).toExist()
        .expect(Locator.inside(handle, Locator.attr("d", "m9 18 6-6-6-6"))).toExist()
        .expect(handle).toHaveStyle({ "--slider-thumb-position": "50%" })
    }))

  it.effect("keeps the parent coordinate unsnapped and reports the new coordinate once per move", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, { fixed: 38, step: 10 })
      yield* play.keydown(slider, "ArrowRight")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "38")
      yield* play.expect(Locator.className("comparison-state")).toHaveText("48:1")
      play.root.setProps({ fixed: 48, step: 10 })
      yield* play.expect(beforeLayer).toHaveStyle({ clipPath: "inset(0 0 0 48%)" })
      yield* play.expect(afterLayer).toHaveStyle({ clipPath: "inset(0 52% 0 0)" })
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("clips out-of-range parent values and emits nothing at the limit", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, { fixed: 130 })
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "100")
      yield* play.keydown(slider, "End")
      play.root.setProps({ fixed: -5 })
      yield* play.keydown(slider, "ArrowLeft")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "0")
      yield* play.expect(Locator.className("comparison-state")).toHaveText("50:0")
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("measures vertical positions from the top and clips both layers", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, { orientation: "vertical", defaultValue: 25 })
      yield* play.expect(slider).toHaveAttributes({ "aria-orientation": "vertical", "aria-valuenow": "25" })
      yield* play.expect(beforeLayer).toHaveStyle({ clipPath: "inset(25% 0 0 0)" })
      yield* play.expect(afterLayer).toHaveStyle({ clipPath: "inset(0 0 75% 0)" })
      yield* play.expect(Locator.inside(handle, Locator.attr("d", "m18 15-6-6-6 6"))).toExist()
      yield* play.expect(Locator.inside(handle, Locator.attr("d", "m6 9 6 6 6-6"))).toExist()
      yield* play.keydown(slider, "ArrowUp")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "24")
      yield* play.keydown(slider, "ArrowDown", { shift: true })
      yield* play.expect(handle).toHaveStyle({ "--slider-thumb-position": "34%" })
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("matches arrow, Shift, Page, Home and End behaviour at the default step", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, {})
      for (const [key, shift, value] of [
        ["ArrowUp", false, 51], ["ArrowDown", false, 52], ["ArrowRight", false, 53],
        ["ArrowLeft", false, 52], ["ArrowRight", true, 62], ["ArrowLeft", true, 52],
        ["PageUp", false, 42], ["PageDown", false, 52], ["Home", false, 0], ["End", false, 100],
      ] as const) {
        yield* play.keydown(slider, key, { shift })
        yield* play.expect(slider).toHaveAttribute("aria-valuenow", String(value))
      }
      yield* play.keydown(slider, "Enter")
      yield* play.expectIgnored()
      yield* play.expect(Locator.className("comparison-state")).toHaveText("100:10")
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("supports a custom step, including Page keys and Shift", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, { step: 5 })
      yield* play.keydown(slider, "ArrowRight")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "55")
      yield* play.keydown(slider, "PageUp")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "5")
      yield* play.keydown(slider, "ArrowRight", { shift: true })
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "55")
      yield* play.keydown(slider, "PageDown")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "100")
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("updates the controlled value and accepts content in all three slots", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, { controlled: true })
      yield* play.expect(Locator.inside(beforeLayer, Locator.attr("src", "/old.png"))).toExist()
      yield* play.expect(Locator.inside(afterLayer, Locator.attr("src", "/new.png"))).toExist()
      yield* play.keydown(slider, "ArrowRight")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "51")
      yield* play.click(HtmlLocator.role("button", { name: "Reset" }))
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "50")
      yield* play.expect(Locator.className("comparison-state")).toHaveText("50:1")
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("moves with the captured pointer until release or cancellation without rounding", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, { step: 10 })
      yield* play.fire(slider, "pointermove", pointerAt(32, 70))
      yield* play.expectIgnored()
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "50")
      for (const stop of ["pointercancel", "pointerup"] as const) {
        yield* play.fire(slider, "pointerdown", pointerAt(100, 70))
        yield* play.fire(slider, "pointermove", pointerAt(25, 70, 2))
        yield* play.expectIgnored()
        yield* play.expect(slider).toHaveAttribute("aria-valuenow", "50")
        yield* play.fire(slider, "pointermove", pointerAt(125, 70))
        yield* play.expect(slider).toHaveAttribute("aria-valuenow", "62.5")
        yield* play.fire(slider, stop, pointerAt(125, 70))
        yield* play.fire(slider, "pointermove", pointerAt(150, 70))
        yield* play.expectIgnored()
        yield* play.expect(slider).toHaveAttribute("aria-valuenow", "62.5")
        yield* play.fire(slider, "pointerdown", pointerAt(125, 70))
        yield* play.fire(slider, "pointermove", pointerAt(100, 70))
        yield* play.fire(slider, "pointerup", pointerAt(100, 70))
      }
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("follows hover without a grip in either orientation and clamps the coordinate", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, { interaction: "hover" })
      yield* play.expect(Locator.className("review-desk-compare-slider-grip")).toHaveCount(0)
      yield* play.fire(slider, "pointermove", pointerAt(150, 70))
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "75")
      play.root.setProps({ interaction: "hover", orientation: "vertical" })
      yield* play.fire(slider, "pointermove", pointerAt(0, 40))
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "20")
      yield* play.fire(slider, "pointermove", pointerAt(0, 180))
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "100")
    }).pipe(Effect.scoped, Effect.provide(host())))

  it.effect("leaves a zero-sized image at its current value", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Parent, { interaction: "hover" })
      yield* play.fire(slider, "pointermove", pointerAt(10, 70))
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "50")
      yield* play.expect(Locator.className("comparison-state")).toHaveText("50:0")
    }).pipe(Effect.scoped, Effect.provide(host(0))))
})
