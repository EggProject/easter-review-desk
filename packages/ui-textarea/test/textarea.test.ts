import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Textarea } from "../src/textarea.ts"

const NoteMessage = UiSchema.TaggedEnum({
  ChangedNote: { value: Schema.String }
})

const NoteField = Html.component({
  name: "NoteField",
  props: Schema.Struct({ note: Schema.String, disabled: Schema.Boolean }),
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    Textarea(h, { props: { value: h.props.note, disabled: h.props.disabled } })
      .class("caller-field")
      .attr("id", "note")
      .attr("rows", "3")
      .attr("aria-label", "Note")
})

const EditableNote = Html.component({
  name: "EditableNote",
  props: Schema.Struct({ disabled: Schema.Boolean }),
  model: Schema.Struct({ note: Schema.String, updates: Schema.Number }),
  message: NoteMessage
}).make({
  init: () => ({ note: "First line", updates: 0 }),
  update: {
    ChangedNote: ($, { value }) =>
      $.evolve({ note: value, updates: $.model.updates + 1 })
  },
  view: (h, model) =>
    h.div(
      Textarea(h, {
        props: { value: model.note, disabled: h.props.disabled },
        onUpdate: ({ value }) => NoteMessage.ChangedNote({ value })
      }).attr("aria-label", "Editable note"),
      h.p.attr("role", "status").children(
        `${String(model.updates)}:${model.note}`
      )
    )
})

const NativeTextarea = Html.component({
  name: "NativeTextarea",
  model: Schema.Struct({ events: Schema.Number }),
  message: Schema.Literal("NativeInput")
}).make({
  init: () => ({ events: 0 }),
  update: ($) => $.evolve({ events: $.model.events + 1 }),
  view: (h, model) =>
    h.div(
      Textarea(h, {
        element: h.textarea
          .class("caller-textarea")
          .attr("data-caller", "yes")
          .on("input", "NativeInput"),
        props: { value: "fixed" }
      }).attr("aria-label", "Native note"),
      h.p.attr("role", "status").children(String(model.events))
    )
})

describe("Textarea", () => {
  it.effect("renders a multi-line value and the consumer's attributes", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(NoteField, {
        note: "First line\nSecond line",
        disabled: false
      })
      const field = HtmlLocator.role("textbox", { name: "Note" })

      scene
        .expect(field)
        .toHaveAccessibleName("Note")
        .expect(field)
        .toHaveAttributes({
          class: "review-desk-textarea caller-field",
          "data-slot": "textarea",
          id: "note",
          rows: "3",
          disabled: false,
          "aria-disabled": false,
          "data-disabled": false
        })
        .expect(field)
        .toHaveValue("First line\nSecond line")
        .props((props) => ({
          ...props,
          note: "One\nTwo\nThree"
        }))
        .expect(field)
        .toHaveValue("One\nTwo\nThree")
    }))

  it.effect("sends multi-line edits to the parent through onUpdate", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(EditableNote, { disabled: false })
      const field = HtmlLocator.role("textbox", { name: "Editable note" })
      const status = Locator.attr("role", "status")

      scene
        .type(field, "First line\nSecond line")
        .expect(status)
        .toHaveText("1:First line Second line")
        .expect(field)
        .toHaveValue("First line\nSecond line")
        .type(field, "Only one line")
        .expect(status)
        .toHaveText("2:Only one line")
        .expect(field)
        .toHaveValue("Only one line")
    }))

  it.effect("disables the field and ignores edits until enabled", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(EditableNote, { disabled: true })
      const field = HtmlLocator.role("textbox", { name: "Editable note" })
      const status = Locator.attr("role", "status")

      scene
        .expect(field)
        .toBeDisabled()
        .expect(field)
        .toHaveAttributes({
          class: "review-desk-textarea",
          "data-slot": "textarea",
          "aria-disabled": false
        })
        .expect(field)
        .toHaveAttribute("disabled")
        .expect(field)
        .toHaveAttribute("data-disabled")
        .expect(field)
        .toHaveValue("First line")
        .expect(status)
        .toHaveText("0:First line")

      expect(() => scene.type(field, "ignored\nline")).toThrow()
      scene
        .expect(field)
        .toHaveValue("First line")
        .expect(status)
        .toHaveText("0:First line")
        .props((props) => ({ ...props, disabled: false }))
        .type(field, "Enabled\nline")
        .expect(field)
        .toHaveValue("Enabled\nline")
        .expect(status)
        .toHaveText("1:Enabled line")
    }))

  it.effect("layers on the caller's element and keeps its input handler", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(NativeTextarea, {})
      const field = HtmlLocator.role("textbox", { name: "Native note" })
      const status = Locator.attr("role", "status")

      scene
        .expect(field)
        .toHaveAttributes({
          class: "caller-textarea review-desk-textarea",
          "data-slot": "textarea",
          "data-caller": "yes"
        })
        .type(field, "edited")
        .expect(status)
        .toHaveText("1")
        .expect(field)
        .toHaveValue("fixed")
    }))
})
