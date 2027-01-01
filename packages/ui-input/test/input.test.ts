import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Input } from "../src/input.ts"

const EmailMessage = UiSchema.TaggedEnum({
  ChangedEmail: { value: Schema.String }
})

const EmailField = Html.component({
  name: "EmailField",
  props: Schema.Struct({ email: Schema.String, disabled: Schema.Boolean }),
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      h.label.attr("for", "email").children("Email"),
      Input(h, { props: { value: h.props.email, disabled: h.props.disabled } })
        .class("email-field")
        .attr("id", "email")
        .attr("type", "email")
        .attr("name", "email")
    )
})

const EditableEmail = Html.component({
  name: "EditableEmail",
  props: Schema.Struct({ disabled: Schema.Boolean }),
  model: Schema.Struct({ email: Schema.String, updates: Schema.Number }),
  message: EmailMessage
}).make({
  init: () => ({ email: "Ada", updates: 0 }),
  update: {
    ChangedEmail: ($, { value }) =>
      $.evolve({ email: value, updates: $.model.updates + 1 })
  },
  view: (h, model) =>
    h.div(
      Input(h, {
        props: { value: model.email, disabled: h.props.disabled },
        onUpdate: ({ value }) => EmailMessage.ChangedEmail({ value })
      })
        .class("email-field")
        .attr("aria-label", "Editable email"),
      h.p.attr("role", "status").children(
        `${String(model.updates)}:${model.email}`
      )
    )
})

const NativeInput = Html.component({
  name: "NativeInput",
  model: Schema.Struct({ events: Schema.Number }),
  message: Schema.Literal("NativeInput")
}).make({
  init: () => ({ events: 0 }),
  update: ($) => $.evolve({ events: $.model.events + 1 }),
  view: (h, model) =>
    h.div(
      Input(h, {
        element: h.input
          .class("caller-input")
          .attr("data-caller", "yes")
          .on("input", "NativeInput"),
        props: { value: "fixed" }
      })
        .attr("type", "text")
        .attr("aria-label", "Native email"),
      h.p.attr("role", "status").children(String(model.events))
    )
})

describe("Input", () => {
  it.effect("renders the consumer's value, attributes and label link", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(EmailField, {
        email: "ada@example.test",
        disabled: false
      })
      const input = HtmlLocator.role("textbox", { name: "Email" })

      scene
        .expect(input)
        .toHaveAccessibleName("Email")
        .expect(input)
        .toHaveAttributes({
          class: "review-desk-input email-field",
          "data-slot": "input",
          id: "email",
          type: "email",
          name: "email",
          disabled: false,
          "aria-disabled": false,
          "data-disabled": false
        })
        .expect(input)
        .toHaveValue("ada@example.test")
        .props((props) => ({ ...props, email: "grace@example.test" }))
        .expect(input)
        .toHaveValue("grace@example.test")
    }))

  it.effect("sends every edit to the parent through onUpdate", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(EditableEmail, { disabled: false })
      const input = HtmlLocator.role("textbox", { name: "Editable email" })
      const status = Locator.attr("role", "status")

      scene
        .type(input, "ada@example.test")
        .expect(status)
        .toHaveText("1:ada@example.test")
        .expect(input)
        .toHaveValue("ada@example.test")
        .type(input, "grace@example.test")
        .expect(status)
        .toHaveText("2:grace@example.test")
        .expect(input)
        .toHaveValue("grace@example.test")
    }))

  it.effect("disables the input and ignores edits until enabled", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(EditableEmail, { disabled: true })
      const input = HtmlLocator.role("textbox", { name: "Editable email" })
      const status = Locator.attr("role", "status")

      scene
        .expect(input)
        .toBeDisabled()
        .expect(input)
        .toHaveAttributes({
          class: "review-desk-input email-field",
          "data-slot": "input",
          "aria-disabled": false
        })
        .expect(input)
        .toHaveAttribute("disabled")
        .expect(input)
        .toHaveAttribute("data-disabled")
        .expect(input)
        .toHaveValue("Ada")
        .expect(status)
        .toHaveText("0:Ada")

      expect(() => scene.type(input, "ignored")).toThrow()
      scene
        .expect(input)
        .toHaveValue("Ada")
        .expect(status)
        .toHaveText("0:Ada")
        .props((props) => ({ ...props, disabled: false }))
        .type(input, "Grace")
        .expect(input)
        .toHaveValue("Grace")
        .expect(status)
        .toHaveText("1:Grace")
    }))

  it.effect("layers on the caller's element and keeps its input handler", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(NativeInput, {})
      const input = HtmlLocator.role("textbox", { name: "Native email" })
      const status = Locator.attr("role", "status")

      scene
        .expect(input)
        .toHaveAttributes({
          class: "caller-input review-desk-input",
          "data-slot": "input",
          "data-caller": "yes",
          type: "text"
        })
        .type(input, "edited")
        .expect(status)
        .toHaveText("1")
        .expect(input)
        .toHaveValue("fixed")
    }))
})
