import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Slider } from "../src/slider.ts"

const HarnessEvents = UiSchema.TaggedEnum({
  Moved: { value: Schema.Number },
  Committed: { value: Schema.Number }
})

const HarnessProps = Schema.Struct({
  initial: Schema.Number,
  min: Schema.optional(Schema.Number),
  max: Schema.optional(Schema.Number),
  step: Schema.optional(Schema.Number),
  largeStep: Schema.optional(Schema.Number),
  orientation: Schema.optional(
    Schema.Literals(["horizontal", "vertical"])
  ),
  disabled: Schema.optional(Schema.Boolean),
  name: Schema.optional(Schema.String)
})

const HarnessMessage = UiSchema.TaggedEnum({
  MovedSlider: { value: Schema.Number },
  CommittedSlider: { value: Schema.Number }
})

const Harness = Html.component({
  name: "SliderHarness",
  props: HarnessProps,
  model: Schema.Struct({
    value: Schema.Number,
    committed: Schema.Number
  }),
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: ($) => ({
    value: $.props.initial,
    committed: $.props.initial
  }),
  update: {
    MovedSlider: ($, { value }) =>
      $.evolve({ value }).emit(HarnessEvents.Moved({ value })),
    CommittedSlider: ($, { value }) =>
      $.evolve({ committed: value })
        .emit(HarnessEvents.Committed({ value }))
  },
  view: (h, model) =>
    h.div(
      Slider(h, {
        props: {
          value: model.value,
          min: h.props.min,
          max: h.props.max,
          step: h.props.step,
          largeStep: h.props.largeStep,
          orientation: h.props.orientation,
          disabled: h.props.disabled
        },
        onEmit: {
          Moved: ({ value }) =>
            typeof value === "number"
              ? HarnessMessage.MovedSlider({ value })
              : undefined,
          Committed: ({ value }) =>
            typeof value === "number"
              ? HarnessMessage.CommittedSlider({ value })
              : undefined
        },
        ariaLabel: "Volume",
        name: h.props.name,
        class: "caller-slider",
        style: "width:50%"
      }),
      h.span
        .attr("role", "status")
        .children(
          String(model.value) + ":" + String(model.committed)
        )
    )
})

const rootLocator = HtmlLocator.role("group", { name: "Volume" })
const sliderLocator = HtmlLocator.role("slider", { name: "Volume" })
const controlLocator = Locator.className("review-desk-slider-control")
const trackLocator = Locator.attr("data-slot", "slider-track")
const rangeLocator = Locator.attr("data-slot", "slider-range")
const rangeWrapLocator = Locator.className("review-desk-slider-range-wrap")
const thumbLocator = Locator.attr("data-slot", "slider-thumb")
const statusLocator = Locator.attr("role", "status")

describe("Slider", () => {
  it.effect("renders the decorated slider structure with one labelled thumb", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        initial: 40,
        name: "volume"
      })

      scene
        .expect(rootLocator).toHaveAttributes({
          class: "caller-slider review-desk-slider",
          role: "group",
          "aria-label": "Volume",
          "data-slot": "slider",
          "data-orientation": "horizontal",
          style: "width:50%"
        })
        .expect(controlLocator).toHaveAttributes({
          class: "review-desk-slider-control",
          "data-orientation": "horizontal"
        })
        .expect(trackLocator).toHaveAttributes({
          class: "review-desk-slider-track",
          "data-slot": "slider-track"
        })
        .expect(rangeWrapLocator).toHaveAttributes({
          class: "review-desk-slider-range-wrap",
          "data-range": "single"
        })
        .expect(Locator.inside(rangeWrapLocator, rangeLocator))
        .toHaveAttributes({
          class: "review-desk-slider-range",
          "data-slot": "slider-range",
          "data-orientation": "horizontal"
        })
        .expect(rangeLocator).toHaveStyle({
          "--slider-indicator-size": "40%"
        })
        .expect(thumbLocator).toHaveAttributes({
          class: "review-desk-slider-thumb",
          "data-slot": "slider-thumb",
          "data-index": "0",
          "data-orientation": "horizontal"
        })
        .expect(thumbLocator).toHaveStyle({
          "--slider-thumb-position": "40%"
        })
        .expect(sliderLocator).toHaveAttributes({
          type: "range",
          min: "0",
          max: "100",
          step: "1",
          "aria-orientation": "horizontal",
          "aria-valuenow": "40",
          "aria-label": "Volume",
          name: "volume",
          "data-slot": false
        })
        .expect(statusLocator).toHaveText("40:40")
    }))

  it.effect("moves the controlled value with the step, large step, Home and End keys", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { initial: 40 })

      yield* play.keydown(sliderLocator, "ArrowRight")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "41")
      yield* play.expect(statusLocator).toHaveText("41:41")
      yield* play.keydown(sliderLocator, "PageUp")
      yield* play.keydown(sliderLocator, "ArrowRight", { shift: true })
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "61")
      yield* play.keydown(sliderLocator, "Home")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "0")
      yield* play.keydown(sliderLocator, "End")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "100")
      yield* play.expect(statusLocator).toHaveText("100:100")

      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Moved({ value: 41 }),
        HarnessEvents.Committed({ value: 41 }),
        HarnessEvents.Moved({ value: 51 }),
        HarnessEvents.Committed({ value: 51 }),
        HarnessEvents.Moved({ value: 61 }),
        HarnessEvents.Committed({ value: 61 }),
        HarnessEvents.Moved({ value: 0 }),
        HarnessEvents.Committed({ value: 0 }),
        HarnessEvents.Moved({ value: 100 }),
        HarnessEvents.Committed({ value: 100 })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("respects the step grid and custom min and max bounds", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: 10,
        min: 10,
        max: 30,
        step: 5,
        largeStep: 10
      })

      yield* play.keydown(sliderLocator, "ArrowRight")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "15")
      yield* play.keydown(sliderLocator, "PageUp")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "25")
      yield* play.keydown(sliderLocator, "End")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "30")
      yield* play.keydown(sliderLocator, "ArrowRight")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "30")
      yield* play.keydown(sliderLocator, "Home")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "10")
      yield* play.expect(statusLocator).toHaveText("10:10")
      yield* play.expect(sliderLocator).toHaveAttributes({
        min: "10",
        max: "30",
        step: "5"
      })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps a vertical slider labelled and moves it with the up and down keys", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: 20,
        orientation: "vertical"
      })

      yield* play.expect(rootLocator)
        .toHaveAttribute("data-orientation", "vertical")
      yield* play.expect(controlLocator)
        .toHaveAttribute("data-orientation", "vertical")
      yield* play.expect(sliderLocator)
        .toHaveAttribute("aria-orientation", "vertical")
      yield* play.expect(thumbLocator).toHaveStyle({
        "--slider-thumb-position": "20%"
      })
      yield* play.keydown(sliderLocator, "ArrowUp")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "21")
      yield* play.keydown(sliderLocator, "ArrowDown")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "20")
      yield* play.expect(statusLocator).toHaveText("20:20")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("disables the thumb input and ignores keys while disabled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: 40,
        disabled: true
      })

      yield* play.expect(sliderLocator).toBeDisabled()
      yield* play.expect(rootLocator).toHaveAttribute("data-disabled", "")
      yield* play.expect(controlLocator)
        .toHaveAttribute("data-disabled", "")
      yield* play.expect(thumbLocator)
        .toHaveAttribute("data-disabled", "")
      yield* play.keydown(sliderLocator, "ArrowRight")
      yield* play.expect(sliderLocator).toHaveAttribute("aria-valuenow", "40")
      yield* play.expect(statusLocator).toHaveText("40:40")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
