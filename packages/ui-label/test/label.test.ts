import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Label } from "../src/label.ts"

const LabeledForm = Html.component({
  name: "LabeledForm",
  props: Schema.Struct({ label: Schema.NonEmptyString }),
  model: Schema.Struct({ clicks: Schema.Number }),
  message: Schema.Literal("ClickedField")
}).make({
  init: () => ({ clicks: 0 }),
  update: ($) => $.evolve({ clicks: $.model.clicks + 1 }),
  view: (h, model) =>
    h.div(
      Label(h, { htmlFor: "email" }).children(h.props.label),
      h.input
        .attr("id", "email")
        .attr("type", "email")
        .value("ada@example.test")
        .on("click", "ClickedField"),
      h.p.attr("role", "status").children(String(model.clicks))
    )
})

const ComposedLabels = Html.component({
  name: "ComposedLabels",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      Label(h, {
        element: h.label
          .class("caller-label")
          .attr("data-caller", "yes")
          .attr("for", "custom"),
        htmlFor: "email"
      }).children("Stacked"),
      Label(h, {
        element: h.label.attr("for", "custom")
      }).children("Kept"),
      Label(h).attr("for", "chained").children("Chained"),
      h.input.attr("id", "email").attr("aria-label", "Email")
    )
})

describe("Label", () => {
  it.effect("renders the caller's text and links the field by id", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(LabeledForm, { label: "Email address" })
      const label = Locator.tag("label")
      const input = HtmlLocator.role("textbox", { name: "Email address" })

      scene
        .expect(label)
        .toHaveAttributes({
          class: "review-desk-label",
          "data-slot": "label",
          for: "email"
        })
        .expect(label)
        .toHaveText("Email address")
        .expect(input)
        .toHaveAccessibleName("Email address")
        .props((props) => ({ ...props, label: "E-mail cím" }))
        .expect(label)
        .toHaveText("E-mail cím")
        .expect(HtmlLocator.role("textbox", { name: "E-mail cím" }))
        .toHaveAccessibleName("E-mail cím")
    }))

  it.effect("layers on a caller's label and keeps the caller's for attribute", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ComposedLabels, {})
      const stacked = Locator.text("Stacked")
      const kept = Locator.text("Kept")
      const chained = Locator.text("Chained")

      scene
        .expect(stacked)
        .toHaveAttributes({
          class: "caller-label review-desk-label",
          "data-slot": "label",
          "data-caller": "yes",
          for: "email"
        })
        .expect(kept)
        .toHaveAttributes({
          class: "review-desk-label",
          "data-slot": "label",
          for: "custom"
        })
        .expect(chained)
        .toHaveAttributes({
          class: "review-desk-label",
          "data-slot": "label",
          for: "chained"
        })
    }))

  it.effect("focuses the field when the label is clicked", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(LabeledForm, { label: "Email address" })
      const label = Locator.tag("label")
      const input = HtmlLocator.role("textbox", { name: "Email address" })

      yield* play.expect(label).toHaveText("Email address")
      yield* play.click(label)
      yield* play.expect(input).toBeFocused()
      yield* play.expect(Locator.attr("role", "status")).toHaveText("1")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
