import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Toggle } from "../src/toggle.ts"

const HarnessEvents = UiSchema.TaggedEnum({
  Toggled: { pressed: Schema.Boolean }
})

const HarnessProps = Schema.Struct({
  initialPressed: Schema.optional(Schema.Boolean),
  variant: Schema.optional(
    Schema.Literals(["default", "segment", "outline"])
  ),
  size: Schema.optional(Schema.Literals(["default", "sm", "lg"])),
  disabled: Schema.optional(Schema.Boolean),
  invalid: Schema.optional(Schema.Boolean)
})

const HarnessMessage = UiSchema.TaggedEnum({
  ToggledToggle: { pressed: Schema.Boolean }
})

const Harness = Html.component({
  name: "ToggleHarness",
  props: HarnessProps,
  model: Schema.Struct({ pressed: Schema.Boolean }),
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: ($) => ({ pressed: $.props.initialPressed ?? false }),
  update: {
    ToggledToggle: ($, { pressed }) =>
      $.evolve({ pressed }).emit(HarnessEvents.Toggled({ pressed }))
  },
  view: (h, model) =>
    h.div(
      Toggle(h, {
        props: {
          pressed: model.pressed,
          disabled: h.props.disabled
        },
        onToggle: ({ pressed }) => HarnessMessage.ToggledToggle({ pressed }),
        variant: h.props.variant,
        size: h.props.size,
        element: h.button
          .class("caller-toggle")
          .attr(
            "aria-invalid",
            h.props.invalid === true ? "true" : undefined
          )
      })
        .children("Accept")
        .attr("data-caller-extra", "yes"),
      h.span.attr("role", "status").children(String(model.pressed))
    )
})

const toggleLocator = HtmlLocator.role("button", { name: "Accept" })
const statusLocator = Locator.attr("role", "status")

describe("Toggle", () => {
  it.effect("renders the default toggle and updates the controlled pressed value", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {})

      scene
        .expect(toggleLocator).toHaveAccessibleName("Accept")
        .expect(toggleLocator).toHaveAttributes({
          class: "caller-toggle review-desk-toggle",
          type: "button",
          "data-slot": "toggle",
          "data-variant": "default",
          "data-size": "default",
          "aria-pressed": "false",
          "aria-disabled": false,
          disabled: false,
          "data-caller-extra": "yes"
        })
        .expect(toggleLocator).toHaveAttribute("data-pressed", false)
        .expect(toggleLocator).toHaveAttribute("data-disabled", false)
        .expect(statusLocator).toHaveText("false")
        .click(toggleLocator)
        .emitted(HarnessEvents.Toggled({ pressed: true }))
        .expect(toggleLocator).toHaveAttribute("aria-pressed", "true")
        .expect(toggleLocator).toHaveAttribute("data-pressed")
        .expect(statusLocator).toHaveText("true")
        .click(toggleLocator)
        .emitted(HarnessEvents.Toggled({ pressed: false }))
        .expect(toggleLocator).toHaveAttribute("aria-pressed", "false")
        .expect(statusLocator).toHaveText("false")
    }))

  it.effect("applies every variant and size and keeps invalid attributes", () =>
    Effect.gen(function*() {
      const segment = yield* HtmlScene.make(Harness, {
        variant: "segment",
        initialPressed: true
      })
      segment
        .expect(toggleLocator).toHaveAttributes({
          class: "caller-toggle review-desk-toggle",
          "data-variant": "segment",
          "data-size": "default",
          "aria-pressed": "true"
        })
        .expect(toggleLocator).toHaveAttribute("data-pressed")

      const outline = yield* HtmlScene.make(Harness, {
        variant: "outline",
        size: "sm",
        invalid: true
      })
      outline.expect(toggleLocator).toHaveAttributes({
        class: "caller-toggle review-desk-toggle",
        "data-variant": "outline",
        "data-size": "sm",
        "aria-invalid": "true",
        "data-slot": "toggle"
      })

      const large = yield* HtmlScene.make(Harness, { size: "lg" })
      large
        .expect(toggleLocator).toHaveAttributes({
          "data-variant": "default",
          "data-size": "lg"
        })
        .click(toggleLocator)
        .emitted(HarnessEvents.Toggled({ pressed: true }))
        .expect(toggleLocator).toHaveAttribute("aria-pressed", "true")
    }))

  it.effect("takes keyboard focus and reports typed toggles", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const root = toggleLocator

      yield* play.focus(root)
      yield* play.expect(root).toBeFocused()
      yield* play.click(root)
      yield* play.expect(root).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(root).toBeFocused()
      yield* play.expect(statusLocator).toHaveText("true")

      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Toggled({ pressed: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the disabled state", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, { disabled: true })

      scene
        .expect(toggleLocator).toBeDisabled()
        .expect(toggleLocator).toHaveAttributes({
          class: "caller-toggle review-desk-toggle",
          "aria-pressed": "false",
          "data-slot": "toggle"
        })
        .expect(toggleLocator).toHaveAttribute("data-disabled")
        .expect(statusLocator).toHaveText("false")
    }))
})
