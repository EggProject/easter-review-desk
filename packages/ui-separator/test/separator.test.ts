import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Separator } from "../src/separator.ts"

const Rule = Html.component({
  name: "SeparatorScene",
  props: Schema.Struct({
    orientation: Schema.Literals(["horizontal", "vertical"]),
    decorative: Schema.Boolean
  }),
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    Separator(h, {
      props: { orientation: h.props.orientation },
      decorative: h.props.decorative
    }).class("caller-rule")
})

const DefaultRule = Html.component({
  name: "DefaultSeparator",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => Separator(h)
})

const ComposedSeparators = Html.component({
  name: "ComposedSeparators",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      Separator(h, {
        element: h.div.class("caller-base").attr("data-caller", "yes"),
        props: { orientation: "vertical" }
      }),
      Separator(h).attr("role", "presentation")
    )
})

describe("Separator", () => {
  it.effect("draws a horizontal separator by default", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DefaultRule, {})
      const rule = Locator.attr("data-slot", "separator")

      scene
        .expect(rule)
        .toHaveAttributes({
          class: "review-desk-separator",
          "data-slot": "separator",
          role: "separator",
          "aria-orientation": "horizontal",
          "data-orientation": "horizontal"
        })
        .expect(HtmlLocator.role("separator"))
        .toHaveAttribute("aria-orientation", "horizontal")
    }))

  it.effect("switches orientation and turns decorative on the same rule", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Rule, {
        orientation: "horizontal",
        decorative: false
      })
      const rule = Locator.attr("data-slot", "separator")

      scene
        .expect(rule)
        .toHaveAttributes({
          class: "review-desk-separator caller-rule",
          "data-slot": "separator",
          role: "separator",
          "aria-orientation": "horizontal",
          "data-orientation": "horizontal"
        })
        .props((props) => ({ ...props, orientation: "vertical" }))
        .expect(rule)
        .toHaveAttributes({
          role: "separator",
          "aria-orientation": "vertical",
          "data-orientation": "vertical"
        })
        .props((props) => ({
          ...props,
          orientation: "horizontal",
          decorative: true
        }))
        .expect(rule)
        .toHaveAttributes({
          role: "none",
          "aria-orientation": false,
          "data-orientation": "horizontal"
        })
        .expect(HtmlLocator.role("separator"))
        .toBeAbsent()
        .props((props) => ({
          ...props,
          orientation: "vertical",
          decorative: true
        }))
        .expect(rule)
        .toHaveAttributes({
          role: "none",
          "aria-orientation": false,
          "data-orientation": "vertical"
        })
    }))

  it.effect("layers on the caller's element and keeps a caller's presentation role", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ComposedSeparators, {})
      const rules = Locator.attr("data-slot", "separator")

      scene
        .expect(Locator.attr("data-caller", "yes"))
        .toHaveAttributes({
          class: "caller-base review-desk-separator",
          "data-slot": "separator",
          role: "separator",
          "aria-orientation": "vertical",
          "data-orientation": "vertical"
        })
        .expect(Locator.attr("role", "presentation"))
        .toHaveAttributes({
          class: "review-desk-separator",
          "data-slot": "separator",
          "aria-orientation": false,
          "data-orientation": "horizontal"
        })
        .expect(rules)
        .toHaveCount(2)
    }))
})
