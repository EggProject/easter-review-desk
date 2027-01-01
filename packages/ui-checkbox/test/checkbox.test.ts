import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Checkbox, CheckboxEvents } from "../src/checkbox.ts"

const HarnessProps = Schema.Struct({
  disabled: Schema.optional(Schema.Boolean),
  readOnly: Schema.optional(Schema.Boolean),
  required: Schema.optional(Schema.Boolean),
  invalid: Schema.optional(Schema.Boolean),
  initialChecked: Schema.optional(Schema.Boolean),
  initialIndeterminate: Schema.optional(Schema.Boolean)
})

const HarnessMessage = UiSchema.TaggedEnum({
  ToggledCheckbox: { checked: Schema.Boolean }
})

const Harness = Html.component({
  name: "CheckboxHarness",
  props: HarnessProps,
  model: Schema.Struct({
    checked: Schema.Boolean,
    indeterminate: Schema.Boolean
  }),
  message: HarnessMessage,
  events: CheckboxEvents
}).make({
  init: ($) => ({
    checked: $.props.initialChecked ?? false,
    indeterminate: $.props.initialIndeterminate ?? false
  }),
  update: {
    ToggledCheckbox: ($, { checked }) =>
      $.evolve({ checked, indeterminate: false }).emit(
        CheckboxEvents.Toggled({ checked })
      )
  },
  view: (h, model) =>
    h.div(
      Checkbox(h, {
        props: {
          checked: model.checked,
          indeterminate: model.indeterminate,
          disabled: h.props.disabled,
          readOnly: h.props.readOnly,
          required: h.props.required
        },
        onEmit: {
          Toggled: ({ checked }) => HarnessMessage.ToggledCheckbox({ checked })
        },
        view: (checkbox) =>
          checkbox
            .root(
              h.button
                .attr("aria-label", "Select all")
                .attr(
                  "aria-invalid",
                  h.props.invalid === true ? "true" : undefined
                )
            )
            .children(checkbox.indicator(h.span))
      }),
      h.span.attr("role", "status").children(
        `${String(model.checked)}:${String(model.indeterminate)}`
      )
    )
})

const checkboxLocator = HtmlLocator.role("checkbox", { name: "Select all" })
const indicatorLocator = Locator.attr("data-slot", "checkbox-indicator")
const statusLocator = Locator.attr("role", "status")

describe("Checkbox", () => {
  it.effect("renders its shared parts, data slots and indicator icon", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})

      yield* play.expect(checkboxLocator).toHaveAttributes({
        class: "review-desk-checkbox",
        type: "button",
        role: "checkbox",
        "aria-checked": "false",
        "data-slot": "checkbox",
        disabled: false,
        "aria-disabled": false,
        "data-checked": false,
        "data-indeterminate": false
      })
      yield* play.expect(checkboxLocator).toHaveAttribute("data-unchecked")
      yield* play.expect(indicatorLocator).toHaveAttributes({
        class: "review-desk-checkbox-indicator",
        "data-slot": "checkbox-indicator",
        "aria-hidden": "true"
      })
      yield* play.expect(indicatorLocator).toHaveAttribute("data-unchecked")
      yield* play.expect(
        Locator.inside(
          indicatorLocator,
          Locator.attr("points", "20 6 9 17 4 12")
        )
      ).toExist()
      yield* play.expect(statusLocator).toHaveText("false:false")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("toggles the controlled value by press and ignores Enter", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const checkbox = checkboxLocator

      yield* play.click(checkbox)
      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "true")
      yield* play.expect(checkbox).toHaveAttribute("data-checked")
      yield* play.expect(checkbox).toHaveAttribute("data-unchecked", false)
      yield* play.expect(indicatorLocator).toHaveAttribute("data-checked")
      yield* play.expect(statusLocator).toHaveText("true:false")

      yield* play.keydown(checkbox, "Enter")
      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "true")
      yield* play.expect(statusLocator).toHaveText("true:false")

      yield* play.click(checkbox)
      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "false")
      yield* play.expect(checkbox).toHaveAttribute("data-unchecked")
      yield* play.expect(statusLocator).toHaveText("false:false")

      expect(play.root.emitted).toStrictEqual([
        CheckboxEvents.Toggled({ checked: true }),
        CheckboxEvents.Toggled({ checked: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the mixed state and clears it on the next toggle", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialIndeterminate: true
      })
      const checkbox = checkboxLocator

      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "mixed")
      yield* play.expect(checkbox).toHaveAttribute("data-indeterminate")
      yield* play.expect(checkbox).toHaveAttribute("data-checked", false)
      yield* play.expect(checkbox).toHaveAttribute("data-unchecked", false)
      yield* play.expect(indicatorLocator).toHaveAttribute("data-indeterminate")
      yield* play.expect(statusLocator).toHaveText("false:true")

      yield* play.click(checkbox)

      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "true")
      yield* play.expect(checkbox).toHaveAttribute("data-indeterminate", false)
      yield* play.expect(checkbox).toHaveAttribute("data-checked")
      yield* play.expect(statusLocator).toHaveText("true:false")
      expect(play.root.emitted).toStrictEqual([
        CheckboxEvents.Toggled({ checked: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps disabled, required and invalid states", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        disabled: true,
        required: true,
        invalid: true
      })

      yield* play.expect(checkboxLocator).toBeDisabled()
      yield* play.expect(checkboxLocator).toHaveAttributes({
        "aria-required": "true",
        "aria-invalid": "true",
        "data-disabled": "",
        "data-required": "",
        "data-slot": "checkbox",
        class: "review-desk-checkbox"
      })
      yield* play.expect(statusLocator).toHaveText("false:false")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("ignores presses in the read-only state", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { readOnly: true })

      yield* play.expect(checkboxLocator).toHaveAttribute("aria-readonly", "true")
      yield* play.expect(checkboxLocator).toHaveAttribute("data-readonly")
      yield* play.click(checkboxLocator)
      yield* play.expect(checkboxLocator).toHaveAttribute("aria-checked", "false")
      yield* play.expect(statusLocator).toHaveText("false:false")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
