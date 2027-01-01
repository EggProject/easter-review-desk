import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Button } from "../src/button.ts"

const DialogActionsMessage = UiSchema.TaggedEnum({
  PressedConfirm: {},
  PressedCancel: {}
})

const DialogActions = Html.component({
  name: "DialogActions",
  model: Schema.Struct({
    confirmPressed: Schema.Boolean,
    cancelPressed: Schema.Boolean
  }),
  message: DialogActionsMessage
}).make({
  init: () => ({ confirmPressed: false, cancelPressed: false }),
  update: {
    PressedConfirm: ($) => $.evolve({ confirmPressed: true }),
    PressedCancel: ($) => $.evolve({ cancelPressed: true })
  },
  view: (h, model) =>
    h.div(
      Button(h, { onPress: DialogActionsMessage.PressedConfirm() }).children("Confirm"),
      Button(h, { variant: "outline", onPress: DialogActionsMessage.PressedCancel() }).children("Cancel"),
      h.p.attr("role", "status").children(
        model.confirmPressed ? "Confirmed" : model.cancelPressed ? "Cancelled" : "Waiting"
      )
    )
})

const ButtonStates = Html.component({
  name: "ButtonStates",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      Button(h, { props: { disabled: true } }).children("Disabled"),
      Button(h, { props: { disabled: true, focusableWhenDisabled: true } }).children("Busy"),
      Button(h, { props: { type: "submit" } }).children("Submit")
    )
})

const SharedElementMessage = UiSchema.TaggedEnum({ PressedShared: {} })

const SharedElementButton = Html.component({
  name: "SharedElementButton",
  model: Schema.Struct({ pressed: Schema.Boolean }),
  message: SharedElementMessage
}).make({
  init: () => ({ pressed: false }),
  update: {
    PressedShared: ($) => $.evolve({ pressed: true })
  },
  view: (h, model) =>
    h.div(
      Button(h, {
        element: h.button.class("caller-class").on("click", SharedElementMessage.PressedShared())
      }).children("Shared"),
      h.p.attr("role", "status").children(model.pressed ? "Pressed" : "Waiting")
    )
})

describe("Button", () => {
  it.effect("renders the default variant and delegates its press", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DialogActions, {})
      const confirm = HtmlLocator.role("button", { name: "Confirm" })

      scene
        .expect(confirm).toHaveAccessibleName("Confirm")
        .expect(confirm).toHaveAttributes({
          class: "review-desk-button",
          type: "button",
          "data-variant": "default",
          disabled: false,
          "aria-disabled": false,
          "data-disabled": false
        })
        .click(confirm)
        .expect(HtmlLocator.role("status")).toHaveText("Confirmed")
    }))

  it.effect("renders the outline variant and delegates its press", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DialogActions, {})
      const cancel = HtmlLocator.role("button", { name: "Cancel" })

      scene
        .expect(cancel).toHaveAccessibleName("Cancel")
        .expect(cancel).toHaveAttributes({
          class: "review-desk-button",
          type: "button",
          "data-variant": "outline",
          disabled: false,
          "aria-disabled": false,
          "data-disabled": false
        })
        .click(cancel)
        .expect(HtmlLocator.role("status")).toHaveText("Cancelled")
    }))

  it.effect("keeps the disabled, focusable and submit states of the kit", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ButtonStates, {})
      const disabled = HtmlLocator.role("button", { name: "Disabled" })
      const busy = HtmlLocator.role("button", { name: "Busy" })
      const submit = HtmlLocator.role("button", { name: "Submit" })

      scene
        .expect(disabled).toBeDisabled()
        .expect(disabled).toHaveAttributes({
          type: "button",
          "data-variant": "default",
          "aria-disabled": false
        })
        .expect(disabled).toHaveAttribute("disabled")
        .expect(disabled).toHaveAttribute("data-disabled")
        .expect(busy).toHaveAttributes({
          type: "button",
          "aria-disabled": "true",
          disabled: false
        })
        .expect(busy).toHaveAttribute("data-disabled")
        .expect(submit).toHaveAttributes({
          type: "submit",
          "data-variant": "default",
          disabled: false,
          "data-disabled": false
        })
    }))

  it.effect("layers on a caller's element without replacing its click handler", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(SharedElementButton, {})
      const shared = HtmlLocator.role("button", { name: "Shared" })

      scene
        .expect(shared).toHaveAttributes({
          class: "caller-class review-desk-button",
          type: "button",
          "data-variant": "default"
        })
        .click(shared)
        .expect(HtmlLocator.role("status")).toHaveText("Pressed")
    }))
})
