import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Switch } from "../src/switch.ts"

const HarnessEvents = UiSchema.TaggedEnum({
  Toggled: { checked: Schema.Boolean }
})

const HarnessProps = Schema.Struct({
  initialChecked: Schema.optional(Schema.Boolean),
  size: Schema.optional(Schema.Literals(["default", "sm"])),
  disabled: Schema.optional(Schema.Boolean),
  readOnly: Schema.optional(Schema.Boolean),
  required: Schema.optional(Schema.Boolean),
  invalid: Schema.optional(Schema.Boolean)
})

const HarnessMessage = UiSchema.TaggedEnum({
  ToggledSwitch: { checked: Schema.Boolean }
})

const Harness = Html.component({
  name: "SwitchHarness",
  props: HarnessProps,
  model: Schema.Struct({ checked: Schema.Boolean }),
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: ($) => ({ checked: $.props.initialChecked ?? false }),
  update: {
    ToggledSwitch: ($, { checked }) =>
      $.evolve({ checked }).emit(HarnessEvents.Toggled({ checked }))
  },
  view: (h, model) =>
    h.div(
      Switch(h, {
        props: {
          checked: model.checked,
          disabled: h.props.disabled,
          readOnly: h.props.readOnly,
          required: h.props.required
        },
        onToggle: ({ checked }) => HarnessMessage.ToggledSwitch({ checked }),
        size: h.props.size,
        element: h.button
          .class("caller-switch")
          .attr("aria-label", "Active")
          .attr(
            "aria-invalid",
            h.props.invalid === true ? "true" : undefined
          )
      }),
      h.span.attr("role", "status").children(String(model.checked))
    )
})

const switchLocator = HtmlLocator.role("switch", { name: "Active" })
const thumbLocator = Locator.attr("data-slot", "switch-thumb")
const statusLocator = Locator.attr("role", "status")

describe("Switch", () => {
  it.effect("renders the default size, its thumb and toggles the controlled value", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {})

      scene
        .expect(switchLocator).toHaveAccessibleName("Active")
        .expect(switchLocator).toHaveAttributes({
          class: "caller-switch review-desk-switch",
          type: "button",
          role: "switch",
          "aria-checked": "false",
          "data-slot": "switch",
          "data-size": "default",
          "data-checked": false,
          "data-disabled": false
        })
        .expect(switchLocator).toHaveAttribute("data-unchecked")
        .expect(Locator.inside(switchLocator, thumbLocator)).toExist()
        .expect(thumbLocator).toHaveAttributes({
          class: "review-desk-switch-thumb",
          "data-slot": "switch-thumb",
          "data-checked": false
        })
        .expect(thumbLocator).toHaveAttribute("data-unchecked")
        .expect(statusLocator).toHaveText("false")
        .click(switchLocator)
        .emitted(HarnessEvents.Toggled({ checked: true }))
        .expect(switchLocator).toHaveAttribute("aria-checked", "true")
        .expect(switchLocator).toHaveAttribute("data-checked")
        .expect(switchLocator).toHaveAttribute("data-unchecked", false)
        .expect(thumbLocator).toHaveAttribute("data-checked")
        .expect(statusLocator).toHaveText("true")
    }))

  it.effect("applies the small size and keeps invalid and caller attributes", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        size: "sm",
        invalid: true
      })

      scene
        .expect(switchLocator).toHaveAttributes({
          class: "caller-switch review-desk-switch",
          "data-size": "sm",
          "aria-invalid": "true",
          "data-slot": "switch"
        })
        .expect(Locator.inside(switchLocator, thumbLocator)).toExist()
        .click(switchLocator)
        .emitted(HarnessEvents.Toggled({ checked: true }))
        .expect(switchLocator).toHaveAttribute("aria-checked", "true")
    }))

  it.effect("takes keyboard focus and reports typed toggles", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const root = switchLocator

      yield* play.focus(root)
      yield* play.expect(root).toBeFocused()
      yield* play.click(root)
      yield* play.expect(root).toHaveAttribute("aria-checked", "true")
      yield* play.expect(root).toBeFocused()
      yield* play.expect(statusLocator).toHaveText("true")

      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Toggled({ checked: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps disabled, required and read-only states", () =>
    Effect.gen(function*() {
      const disabledPlay = yield* HtmlPlay.make(Harness, {
        disabled: true,
        required: true
      })

      yield* disabledPlay.expect(switchLocator).toBeDisabled()
      yield* disabledPlay.expect(switchLocator).toHaveAttributes({
        class: "caller-switch review-desk-switch",
        "aria-required": "true",
        "data-required": "",
        "data-disabled": "",
        "data-slot": "switch"
      })
      yield* disabledPlay.expect(statusLocator).toHaveText("false")
      expect(disabledPlay.root.emitted).toStrictEqual([])

      const readOnlyScene = yield* HtmlScene.make(Harness, { readOnly: true })
      readOnlyScene
        .expect(switchLocator).toHaveAttribute("aria-readonly", "true")
        .expect(switchLocator).toHaveAttribute("data-readonly")
        .expect(statusLocator).toHaveText("false")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
