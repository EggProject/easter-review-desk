import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet
} from "../src/field.ts"

const ContactMessage = UiSchema.TaggedEnum({
  ChangedEmail: { value: Schema.String }
})

const FieldStructureProps = Schema.Struct({
  orientation: Schema.Literals(["vertical", "horizontal", "responsive"]),
  invalid: Schema.Boolean,
  disabled: Schema.Boolean
})

const FieldStructure = Html.component({
  name: "FieldStructure",
  props: FieldStructureProps,
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      FieldSet(h).attr("data-first", "yes").children(
        FieldLegend(h).children("Contact"),
        FieldGroup(h).children(
          Field(h, {
            orientation: h.props.orientation,
            invalid: h.props.invalid,
            disabled: h.props.disabled
          }).children(
            FieldLabel(h, { htmlFor: "name" }).children("Name"),
            h.input.attr("id", "name").attr("type", "text"),
            FieldContent(h).children(
              FieldDescription(h).children("Shown to reviewers")
            ),
            FieldError(h, {
              errors: [{ message: "Required" }, { message: "Required" }]
            })?.attr("id", "name-error")
          )
        )
      ),
      FieldSet(h).children(
        FieldLegend(h, "label").children("Preferences")
      )
    )
})

const LabeledField = Html.component({
  name: "LabeledField",
  model: Schema.Struct({ email: Schema.String, updates: Schema.Number }),
  message: ContactMessage
}).make({
  init: () => ({ email: "ada@example.test", updates: 0 }),
  update: {
    ChangedEmail: ($, { value }) =>
      $.evolve({ email: value, updates: $.model.updates + 1 })
  },
  view: (h, model) =>
    h.div(
      Field(h).children(
        FieldLabel(h, { htmlFor: "email" }).children("Email address"),
        h.input
          .attr("id", "email")
          .attr("type", "email")
          .attr("aria-describedby", "email-hint")
          .value(model.email)
          .on("input", ({ value }) =>
            ContactMessage.ChangedEmail({ value })
          ),
        FieldDescription(h)
          .attr("id", "email-hint")
          .children("Used for sign-in"),
        FieldError(h, { errors: [] })?.attr("id", "email-error")
      ),
      h.p.attr("role", "status").children(
        `${String(model.updates)}:${model.email}`
      )
    )
})

const DuplicateError = Html.component({
  name: "DuplicateError",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      FieldError(h, {
        errors: [{ message: "Required" }, { message: "Required" }]
      })
    )
})

const MultipleErrors = Html.component({
  name: "MultipleErrors",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      FieldError(h, {
        errors: [
          { message: "Required" },
          { message: "Too short" },
          { message: "Required" }
        ]
      })
    )
})

const EmptyErrors = Html.component({
  name: "EmptyErrors",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      FieldError(h, { errors: [] }),
      FieldError(h, { errors: [undefined] }),
      FieldError(h, { errors: [{ message: "" }] }),
      FieldError(h, { errors: [{}] }),
      FieldError(h, { errors: [{}, { message: "" }] })
    )
})

const CustomError = Html.component({
  name: "CustomError",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      FieldError(h, {
        errors: [{ message: "Server error" }, { message: "Retry later" }],
        children: "Custom message"
      })
        ?.attr("id", "custom-error")
        .attr("data-caller", "yes")
    )
})

const statusLocator = Locator.attr("role", "status")

describe("Field", () => {
  it.effect("renders its set, legend, group, content and labels", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(FieldStructure, {
        orientation: "vertical",
        invalid: false,
        disabled: false
      })
      const fields = Locator.attr("data-slot", "field")
      const label = Locator.attr("data-slot", "field-label")

      scene
        .expect(Locator.tag("fieldset"))
        .toHaveCount(2)
        .expect(Locator.attr("data-first", "yes"))
        .toHaveAttributes({
          class: "review-desk-field-set",
          "data-slot": "field-set",
          "data-first": "yes"
        })
        .expect(Locator.attr("data-slot", "field-legend"))
        .toHaveCount(2)
        .expect(Locator.attr("data-variant", "legend"))
        .toHaveAttributes({
          class: "review-desk-field-legend",
          "data-slot": "field-legend",
          "data-variant": "legend"
        })
        .expect(Locator.attr("data-variant", "legend"))
        .toHaveText("Contact")
        .expect(Locator.attr("data-variant", "label"))
        .toHaveAttributes({
          class: "review-desk-field-legend",
          "data-slot": "field-legend",
          "data-variant": "label"
        })
        .expect(Locator.attr("data-variant", "label"))
        .toHaveText("Preferences")
        .expect(Locator.attr("data-slot", "field-group"))
        .toHaveAttributes({
          class: "review-desk-field-group",
          "data-slot": "field-group"
        })
        .expect(fields)
        .toHaveAttributes({
          class: "review-desk-field",
          "data-slot": "field",
          role: "group",
          "data-orientation": "vertical"
        })
        .expect(fields)
        .toHaveAttribute("data-invalid", false)
        .expect(fields)
        .toHaveAttribute("data-disabled", false)
        .expect(HtmlLocator.role("group"))
        .toHaveCount(3)
        .expect(Locator.attr("data-slot", "field-content"))
        .toHaveAttributes({
          class: "review-desk-field-content",
          "data-slot": "field-content"
        })
        .expect(label)
        .toHaveAttributes({
          class: "review-desk-label review-desk-field-label",
          "data-slot": "field-label",
          for: "name"
        })
        .expect(Locator.attr("data-slot", "field-description"))
        .toHaveAttributes({
          class: "review-desk-field-description",
          "data-slot": "field-description"
        })
        .expect(Locator.attr("data-slot", "field-description"))
        .toHaveText("Shown to reviewers")
        .expect(HtmlLocator.role("textbox", { name: "Name" }))
        .toHaveAttributes({ id: "name", type: "text" })
        .expect(Locator.attr("data-slot", "field-error"))
        .toHaveAttributes({
          class: "review-desk-field-error",
          "data-slot": "field-error",
          role: "alert",
          id: "name-error"
        })
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Required")
    }))

  it.effect("changes orientation and carries the invalid and disabled flags", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(FieldStructure, {
        orientation: "vertical",
        invalid: false,
        disabled: false
      })
      const fields = Locator.attr("data-slot", "field")

      scene
        .props((props) => ({
          ...props,
          orientation: "horizontal",
          invalid: true,
          disabled: true
        }))
        .expect(fields)
        .toHaveAttributes({
          class: "review-desk-field",
          "data-slot": "field",
          role: "group",
          "data-orientation": "horizontal",
          "data-invalid": "true",
          "data-disabled": "true"
        })
        .props((props) => ({ ...props, orientation: "responsive" }))
        .expect(fields)
        .toHaveAttribute("data-orientation", "responsive")
    }))

  it.effect("links the label to the control and sends input events", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(LabeledField, {})
      const input = HtmlLocator.role("textbox", { name: "Email address" })

      scene
        .expect(Locator.attr("data-slot", "field-label"))
        .toHaveAttributes({
          class: "review-desk-label review-desk-field-label",
          "data-slot": "field-label",
          for: "email"
        })
        .expect(input)
        .toHaveAccessibleName("Email address")
        .expect(input)
        .toHaveAttributes({
          id: "email",
          type: "email",
          "aria-describedby": "email-hint"
        })
        .expect(Locator.attr("data-slot", "field-description"))
        .toHaveAttributes({
          class: "review-desk-field-description",
          "data-slot": "field-description",
          id: "email-hint"
        })
        .expect(Locator.attr("data-slot", "field-error"))
        .toHaveCount(0)
        .expect(HtmlLocator.role("alert"))
        .toHaveCount(0)
        .expect(input)
        .toHaveValue("ada@example.test")
        .type(input, "grace@example.test")
        .expect(input)
        .toHaveValue("grace@example.test")
        .expect(statusLocator)
        .toHaveText("1:grace@example.test")
    }))

  it.effect("exposes a focusable textbox by its label", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(LabeledField, {})
      const label = Locator.tag("label")
      const input = HtmlLocator.role("textbox", { name: "Email address" })

      yield* play.expect(label).toHaveText("Email address")
      yield* play.focus(input)
      yield* play.expect(input).toBeFocused()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("collapses repeated error messages into one text", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DuplicateError, {})

      scene
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Required")
        .expect(HtmlLocator.role("alert"))
        .toHaveAttributes({
          class: "review-desk-field-error",
          "data-slot": "field-error",
          role: "alert"
        })
        .expect(Locator.tag("ul"))
        .toHaveCount(0)
    }))

  it.effect("lists distinct error messages once each", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(MultipleErrors, {})

      scene
        .expect(HtmlLocator.role("alert"))
        .toExist()
        .expect(Locator.tag("ul"))
        .toHaveAttributes({ class: "review-desk-field-error-list" })
        .expect(Locator.tag("li"))
        .toHaveCount(2)
        .expect(Locator.text("Required"))
        .toExist()
        .expect(Locator.text("Too short"))
        .toExist()
    }))

  it.effect("renders no alert for empty or missing error messages", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(EmptyErrors, {})

      scene
        .expect(HtmlLocator.role("alert"))
        .toHaveCount(0)
        .expect(Locator.attr("data-slot", "field-error"))
        .toHaveCount(0)
    }))

  it.effect("prefers caller children over the error list", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(CustomError, {})

      scene
        .expect(HtmlLocator.role("alert"))
        .toHaveAttributes({
          class: "review-desk-field-error",
          "data-slot": "field-error",
          role: "alert",
          id: "custom-error",
          "data-caller": "yes"
        })
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Custom message")
        .expect(Locator.tag("ul"))
        .toHaveCount(0)
    }))
})
