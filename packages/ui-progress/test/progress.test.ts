import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Progress } from "../src/progress.ts"

const ProgressHarness = Html.component({
  name: "ProgressHarness",
  props: Schema.Struct({
    value: Schema.NullOr(Schema.Number),
    min: Schema.optional(Schema.Number),
    max: Schema.optional(Schema.Number),
    valueText: Schema.optional(Schema.String),
    display: Schema.optional(Schema.String)
  }),
  model: Schema.Struct({ pressed: Schema.Boolean }),
  message: Schema.Literal("Pressed")
}).make({
  init: () => ({ pressed: false }),
  update: ($) => $.evolve({ pressed: true }),
  view: (h, model) =>
    Progress(h, {
      props: {
        value: h.props.value,
        ...(h.props.min === undefined ? {} : { min: h.props.min }),
        ...(h.props.max === undefined ? {} : { max: h.props.max }),
        ...(h.props.valueText === undefined
          ? {}
          : { valueText: h.props.valueText })
      },
      class: "panel",
      label: "Uploading",
      value: h.props.display === undefined ? true : h.props.display,
      children: [
        h.button.on("click", "Pressed").children("Retry"),
        h.span.attr("role", "status").children(
          model.pressed ? "Pressed" : "Waiting"
        )
      ]
    })
})

const root = Locator.attr("data-slot", "progress")
const label = Locator.attr("data-slot", "progress-label")
const value = Locator.attr("data-slot", "progress-value")
const indicator = Locator.attr("data-slot", "progress-indicator")

describe("Progress", () => {
  it.effect("draws the label, default value and track and forwards actions", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ProgressHarness, { value: 50 })

      scene
        .expect(HtmlLocator.role("progressbar", { name: "Uploading" }))
        .toHaveAttributes({
          class: "review-desk-progress panel",
          "aria-valuemin": "0",
          "aria-valuemax": "100",
          "aria-valuenow": "50",
          "aria-valuetext": "50%"
        })
        .expect(root).toHaveAttribute("data-progressing")
        .expect(root).toHaveAttribute("data-complete", false)
        .expect(root).toHaveAttribute("data-indeterminate", false)
        .expect(label).toHaveAttributes({
          class: "review-desk-progress-label",
          role: "presentation"
        })
        .expect(label).toHaveText("Uploading")
        .expect(value).toHaveAttributes({
          class: "review-desk-progress-value",
          "aria-hidden": "true"
        })
        .expect(value).toHaveText("50%")
        .expect(Locator.attr("data-slot", "progress-track")).toHaveAttribute(
          "class",
          "review-desk-progress-track"
        )
        .expect(indicator).toHaveAttribute(
          "class",
          "review-desk-progress-indicator"
        )
        .expect(indicator).toHaveStyle({ width: "50%" })
        .click(HtmlLocator.role("button", { name: "Retry" }))
        .expect(Locator.attr("role", "status")).toHaveText("Pressed")
    }))

  const rangeCases: ReadonlyArray<{
    readonly name: string
    readonly props: {
      readonly value: number
      readonly min: number
      readonly max: number
    }
    readonly min: string
    readonly max: string
    readonly now: string
    readonly text: string
    readonly width: string
    readonly complete: boolean
    readonly progressing: boolean
  }> = [
    {
      name: "a custom range",
      props: { value: 3, min: 0, max: 10 },
      min: "0",
      max: "10",
      now: "3",
      text: "30%",
      width: "30%",
      complete: false,
      progressing: true
    },
    {
      name: "a value below the minimum",
      props: { value: 5, min: 10, max: 20 },
      min: "10",
      max: "20",
      now: "10",
      text: "0%",
      width: "0%",
      complete: false,
      progressing: true
    },
    {
      name: "a value above the maximum",
      props: { value: 25, min: 10, max: 20 },
      min: "10",
      max: "20",
      now: "20",
      text: "100%",
      width: "100%",
      complete: true,
      progressing: false
    }
  ]

  for (const rangeCase of rangeCases) {
    it.effect("clamps " + rangeCase.name, () =>
      Effect.gen(function*() {
        const scene = yield* HtmlScene.make(ProgressHarness, rangeCase.props)

        scene
          .expect(HtmlLocator.role("progressbar", { name: "Uploading" }))
          .toHaveAttributes({
            "aria-valuemin": rangeCase.min,
            "aria-valuemax": rangeCase.max,
            "aria-valuenow": rangeCase.now,
            "aria-valuetext": rangeCase.text
          })
          .expect(root).toHaveAttribute(
            "data-progressing",
            rangeCase.progressing ? "" : false
          )
          .expect(root).toHaveAttribute(
            "data-complete",
            rangeCase.complete ? "" : false
          )
          .expect(value).toHaveText(rangeCase.text)
          .expect(indicator).toHaveStyle({ width: rangeCase.width })
      }))
  }

  it.effect("keeps an unknown value indeterminate", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ProgressHarness, { value: null })

      scene
        .expect(HtmlLocator.role("progressbar", { name: "Uploading" }))
        .toHaveAttributes({
          "aria-valuemin": "0",
          "aria-valuemax": "100",
          "aria-valuenow": false,
          "aria-valuetext": false
        })
        .expect(root).toHaveAttribute("data-indeterminate")
        .expect(root).toHaveAttribute("data-progressing", false)
        .expect(root).toHaveAttribute("data-complete", false)
        .expect(value).toHaveText("")
        .expect(indicator).toHaveAttribute("data-indeterminate")
        .expect(indicator).toHaveStyle({ width: false })
    }))

  it.effect("shows the given valueText while indeterminate", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ProgressHarness, {
        value: null,
        valueText: "Waiting"
      })

      scene
        .expect(HtmlLocator.role("progressbar", { name: "Uploading" }))
        .toHaveAttributes({
          "aria-valuenow": false,
          "aria-valuetext": "Waiting"
        })
        .expect(value).toHaveText("Waiting")
        .expect(indicator).toHaveAttribute("data-indeterminate")
        .expect(indicator).toHaveStyle({ width: false })
    }))

  it.effect("draws custom value content", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ProgressHarness, {
        value: 50,
        display: "Half"
      })

      scene
        .expect(value).toHaveText("Half")
        .expect(indicator).toHaveStyle({ width: "50%" })
    }))
})
