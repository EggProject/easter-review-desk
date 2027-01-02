import { describe, expect, it } from "@effect/vitest"
import { MarkColor } from "@easter-review-desk/ui-mark-color-picker/mark-color-picker"
import { MarkShape } from "@easter-review-desk/ui-mark-shape-picker/mark-shape-picker"
import { Effect, Layer, Schema } from "effect"
import { Html } from "effect/ui/html"
import {
  HtmlLocator,
  HtmlPlay,
  TestHtmlHost
} from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  PictureMarkForm,
  PictureMarkFormEvents
} from "../src/picture-mark-form.ts"

const colorNames = {
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  purple: "Purple"
}

const shapeNames = {
  rect: "Rectangle",
  ellipse: "Circle"
}

const defaultColor: MarkColor = "blue"
const defaultShape: MarkShape = "rect"

const HarnessProps = Schema.Struct({
  initialNote: Schema.String,
  initialColor: Schema.optional(MarkColor),
  initialShape: Schema.optional(MarkShape),
  look: Schema.optional(
    Schema.Literals(["none", "color", "color-and-shape"])
  ),
  label: Schema.optional(Schema.String),
  hint: Schema.optional(Schema.String),
  cancelKey: Schema.optional(Schema.String),
  canSave: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean),
  focusNote: Schema.optional(Schema.Literals(["start", "end"]))
})

const Harness = Html.component({
  name: "PictureMarkFormHarness",
  props: HarnessProps,
  model: Schema.Struct({
    note: Schema.String,
    color: MarkColor,
    shape: MarkShape
  }),
  message: PictureMarkFormEvents,
  events: PictureMarkFormEvents
}).make({
  init: ($) => ({
    note: $.props.initialNote,
    color: $.props.initialColor ?? defaultColor,
    shape: $.props.initialShape ?? defaultShape
  }),
  update: {
    ChangedNote: ($, { note }) =>
      $.evolve({ note }).emit(PictureMarkFormEvents.ChangedNote({ note })),
    ChangedColor: ($, { color }) =>
      $.evolve({ color }).emit(PictureMarkFormEvents.ChangedColor({ color })),
    ChangedShape: ($, { shape }) =>
      $.evolve({ shape }).emit(PictureMarkFormEvents.ChangedShape({ shape })),
    RequestedSave: ($, { note, color, shape }) =>
      $.emit(
        PictureMarkFormEvents.RequestedSave({
          note,
          ...(color === undefined ? {} : { color }),
          ...(shape === undefined ? {} : { shape })
        })
      ),
    RequestedCancel: ($) => $.emit(PictureMarkFormEvents.RequestedCancel())
  },
  view: (h, model) => {
    const look = h.props.look ?? "color-and-shape"
    return PictureMarkForm(h, {
      props: {
        label: h.props.label ?? "Note",
        ...(h.props.hint === undefined ? {} : { hint: h.props.hint }),
        note: model.note,
        saveLabel: "Save",
        cancelLabel: "Cancel",
        cancelKey: h.props.cancelKey ?? "Escape",
        ...(h.props.canSave === undefined
          ? {}
          : { canSave: h.props.canSave }),
        ...(h.props.disabled === undefined
          ? {}
          : { disabled: h.props.disabled }),
        ...(h.props.focusNote === undefined
          ? {}
          : { focusNote: h.props.focusNote }),
        ...(look === "none"
          ? {}
          : {
              colorPicker: {
                color: model.color,
                label: "Color",
                names: colorNames
              }
            }),
        ...(look === "color-and-shape"
          ? {
              shapePicker: {
                shape: model.shape,
                label: "Shape",
                names: shapeNames
              }
            }
          : {})
      },
      onEmit: (event) => event
    })
  }
})

interface HostCall {
  readonly operation: "scrollIntoView" | "select"
  readonly options: unknown
}

describe("PictureMarkForm", () => {
  it.effect("renders the note field, hint, look controls and actions", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlPlay.make(Harness, {
        initialNote: "Check contrast",
        initialColor: "green",
        initialShape: "ellipse",
        label: "Mark text",
        hint: "What is still missing"
      })
      const note = HtmlLocator.role("textbox", { name: "Mark text" })
      const save = HtmlLocator.role("button", { name: "Save" })
      const cancel = HtmlLocator.role("button", { name: "Cancel" })
      const label = Locator.attr("data-slot", "field-label")
      const description = Locator.attr("data-slot", "field-description")
      const field = Locator.attr("data-slot", "field")

      yield* scene.expect(Locator.tag("form"))
        .toHaveAttributes({
          class: "review-desk-picture-mark-form"
        })
      yield* scene.expect(Locator.attr("data-slot", "field-group"))
        .toHaveAttributes({
          class: "review-desk-field-group",
          "data-slot": "field-group"
        })
      yield* scene.expect(field)
        .toHaveAttributes({
          class: "review-desk-field",
          role: "group",
          "data-slot": "field",
          "data-orientation": "vertical"
        })
      yield* scene.expect(field)
        .toHaveAttribute("data-disabled", false)
      yield* scene.expect(label)
        .toHaveAttributes({
          class: "review-desk-label review-desk-field-label",
          "data-slot": "field-label"
        })
      yield* scene.expect(label)
        .toHaveText("Mark text")
      yield* scene.expect(note)
        .toHaveAccessibleName("Mark text")
      yield* scene.expect(note)
        .toHaveValue("Check contrast")
      yield* scene.expect(note)
        .toHaveAttributes({
          class: "review-desk-textarea",
          "data-slot": "textarea",
          disabled: false,
          "aria-disabled": false,
          "data-disabled": false
        })
      yield* scene.expect(description)
        .toHaveAttributes({
          class: "review-desk-field-description",
          "data-slot": "field-description"
        })
      yield* scene.expect(description)
        .toHaveText("What is still missing")
      yield* scene.expect(Locator.className("review-desk-picture-mark-form-controls"))
        .toExist()
      yield* scene.expect(Locator.className("review-desk-picture-mark-form-look"))
        .toHaveAttributes({
          class: "review-desk-picture-mark-form-look"
        })
      yield* scene.expect(Locator.className("review-desk-picture-mark-form-look"))
        .toHaveAttribute("disabled", false)
      yield* scene.expect(Locator.className("review-desk-picture-mark-form-actions"))
        .toExist()
      yield* scene.expect(HtmlLocator.role("group", { name: "Shape" }))
        .toExist()
      yield* scene.expect(HtmlLocator.role("group", { name: "Color" }))
        .toExist()
      yield* scene.expect(save)
        .toHaveAttributes({
          class: "review-desk-button",
          type: "submit",
          "data-variant": "default",
          disabled: false,
          "data-disabled": false
        })
      yield* scene.expect(cancel)
        .toHaveAttributes({
          class: "review-desk-button",
          type: "button",
          "data-variant": "outline",
          disabled: false,
          "data-disabled": false
        })

      const noteAttrs = scene.root.get(note).attrs
      const labelAttrs = scene.root.get(label).attrs
      const descriptionAttrs = scene.root.get(description).attrs
      if (
        noteAttrs === undefined ||
        labelAttrs === undefined ||
        descriptionAttrs === undefined
      ) {
        return yield* Effect.die(
          new Error("PictureMarkForm: expected the note field elements")
        )
      }
      expect(labelAttrs.for).toBeDefined()
      expect(noteAttrs.id).toBeDefined()
      expect(descriptionAttrs.id).toBeDefined()
      expect(labelAttrs.for).toBe(noteAttrs.id)
      expect(noteAttrs["aria-describedby"]).toBe(descriptionAttrs.id)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("hides the description and look controls when they are absent", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlPlay.make(Harness, {
        initialNote: "Text note",
        look: "none"
      })
      const note = HtmlLocator.role("textbox", { name: "Note" })

      yield* scene.expect(note)
        .toHaveAttribute("aria-describedby", false)
      yield* scene.expect(Locator.attr("data-slot", "field-description"))
        .toBeAbsent()
      yield* scene.expect(Locator.tag("fieldset"))
        .toBeAbsent()
      yield* scene.expect(HtmlLocator.role("group", { name: "Shape" }))
        .toBeAbsent()
      yield* scene.expect(HtmlLocator.role("group", { name: "Color" }))
        .toBeAbsent()

      const emptyHint = yield* HtmlPlay.make(Harness, {
        initialNote: "Text note",
        look: "none",
        hint: ""
      })
      yield* emptyHint.expect(Locator.attr("data-slot", "field-description"))
        .toBeAbsent()
      yield* emptyHint.expect(HtmlLocator.role("textbox", { name: "Note" }))
        .toHaveAttribute("aria-describedby", false)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("edits the note and look controls and requests a save with the current state", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Check contrast",
        initialColor: "blue",
        initialShape: "rect",
        label: "Mark text"
      })
      const note = HtmlLocator.role("textbox", { name: "Mark text" })
      const save = HtmlLocator.role("button", { name: "Save" })

      yield* play.expect(HtmlLocator.role("group", { name: "Shape" })).toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "Color" })).toExist()
      yield* play.type(note, "Check contrast and spacing")
      yield* play.click(HtmlLocator.role("button", { name: "Circle" }))
      yield* play.click(HtmlLocator.role("button", { name: "Green" }))
      yield* play.expect(HtmlLocator.role("button", { name: "Circle" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Green" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(save).toBeEnabled()
      yield* play.click(save)

      expect(play.root.emitted).toStrictEqual([
        PictureMarkFormEvents.ChangedNote({
          note: "Check contrast and spacing"
        }),
        PictureMarkFormEvents.ChangedShape({ shape: "ellipse" }),
        PictureMarkFormEvents.ChangedColor({ color: "green" }),
        PictureMarkFormEvents.RequestedSave({
          note: "Check contrast and spacing",
          color: "green",
          shape: "ellipse"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows only the color picker for a color-only look and omits the shape on save", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Highlight",
        initialColor: "yellow",
        look: "color"
      })
      const save = HtmlLocator.role("button", { name: "Save" })

      yield* play.expect(HtmlLocator.role("group", { name: "Color" })).toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "Shape" })).toBeAbsent()
      yield* play.expect(Locator.tag("fieldset")).toExist()
      yield* play.click(HtmlLocator.role("button", { name: "Purple" }))
      yield* play.click(save)

      expect(play.root.emitted).toStrictEqual([
        PictureMarkFormEvents.ChangedColor({ color: "purple" }),
        PictureMarkFormEvents.RequestedSave({
          note: "Highlight",
          color: "purple"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders no look controls for a text mark and saves the note only", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Text note",
        look: "none"
      })
      const save = HtmlLocator.role("button", { name: "Save" })

      yield* play.expect(Locator.tag("fieldset")).toBeAbsent()
      yield* play.click(save)

      expect(play.root.emitted).toStrictEqual([
        PictureMarkFormEvents.RequestedSave({ note: "Text note" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps Save disabled for a whitespace note until the note has text", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "   ",
        look: "none"
      })
      const note = HtmlLocator.role("textbox", { name: "Note" })
      const save = HtmlLocator.role("button", { name: "Save" })

      yield* play.expect(save).toBeDisabled()
      yield* play.submit(note)
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([])
      yield* play.type(note, "  Ready  ")
      yield* play.expect(save).toBeEnabled()
      yield* play.click(save)

      expect(play.root.emitted).toStrictEqual([
        PictureMarkFormEvents.ChangedNote({ note: "  Ready  " }),
        PictureMarkFormEvents.RequestedSave({ note: "  Ready  " })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps Save disabled and ignores submit while Cancel still works when canSave is false", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Ready",
        look: "none",
        canSave: false
      })
      const note = HtmlLocator.role("textbox", { name: "Note" })
      const save = HtmlLocator.role("button", { name: "Save" })
      const cancel = HtmlLocator.role("button", { name: "Cancel" })

      yield* play.expect(save).toBeDisabled()
      yield* play.expect(cancel).toBeEnabled()
      yield* play.submit(note)
      yield* play.expectIgnored()
      yield* play.click(cancel)

      expect(play.root.emitted).toStrictEqual([
        PictureMarkFormEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("disables the note, look controls and Save while sending but keeps Cancel usable", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Ready",
        disabled: true
      })
      const note = HtmlLocator.role("textbox", { name: "Note" })
      const save = HtmlLocator.role("button", { name: "Save" })
      const cancel = HtmlLocator.role("button", { name: "Cancel" })

      yield* play.expect(note).toBeDisabled()
      yield* play.expect(Locator.attr("data-slot", "field"))
        .toHaveAttribute("data-disabled", "true")
      yield* play.expect(Locator.tag("fieldset"))
        .toHaveAttribute("disabled")
      yield* play.expect(HtmlLocator.role("button", { name: "Green" }))
        .toBeDisabled()
      yield* play.expect(HtmlLocator.role("button", { name: "Circle" }))
        .toBeDisabled()
      yield* play.expect(save).toBeDisabled()
      yield* play.expect(cancel).toBeEnabled()
      yield* play.click(cancel)

      expect(play.root.emitted).toStrictEqual([
        PictureMarkFormEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("requests cancel on Escape outside composition and ignores other key presses", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Draft",
        look: "none"
      })
      const note = HtmlLocator.role("textbox", { name: "Note" })

      yield* play.keydown(note, "Escape", { composing: true })
      yield* play.expectIgnored()
      yield* play.keydown(note, "Enter")
      yield* play.expectIgnored()
      yield* play.keydown(note, "Escape")

      expect(play.root.emitted).toStrictEqual([
        PictureMarkFormEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("uses the cancel key supplied by the caller", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Draft",
        look: "none",
        cancelKey: "F2"
      })
      const note = HtmlLocator.role("textbox", { name: "Note" })

      yield* play.keydown(note, "Escape")
      yield* play.expectIgnored()
      yield* play.keydown(note, "F2")

      expect(play.root.emitted).toStrictEqual([
        PictureMarkFormEvents.RequestedCancel()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("edits externally held state, scrolls into view and focuses the end of the note", () => {
    const calls: Array<HostCall> = []
    const hostLayer = TestHtmlHost.layer({
      scrollIntoView: (_element, options) => {
        calls.push({ operation: "scrollIntoView", options })
      },
      select: (_element, options) => {
        calls.push({ operation: "select", options })
      }
    })
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Existing note",
        initialColor: "green",
        initialShape: "ellipse",
        label: "Mark text",
        focusNote: "end"
      })
      const note = HtmlLocator.role("textbox", { name: "Mark text" })

      yield* play.expect(note).toBeFocused()
      yield* play.expect(note).toHaveValue("Existing note")
      yield* play.expect(HtmlLocator.role("button", { name: "Green" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("button", { name: "Circle" }))
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(HtmlLocator.role("group", { name: "Shape" })).toExist()
      yield* play.expect(HtmlLocator.role("group", { name: "Color" })).toExist()
      const scrollCalls = calls.filter(
        (call) => call.operation === "scrollIntoView"
      )
      const selectCalls = calls.filter((call) => call.operation === "select")
      expect(scrollCalls).toHaveLength(1)
      expect(scrollCalls[0]?.options).toMatchObject({ block: "nearest" })
      expect(selectCalls).toHaveLength(1)
      expect(selectCalls[0]?.options).toMatchObject({ start: 13 })
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), hostLayer))
    )
  })

  it.effect("places the caret at the start when requested", () => {
    const calls: Array<HostCall> = []
    const hostLayer = TestHtmlHost.layer({
      select: (_element, options) => {
        calls.push({ operation: "select", options })
      }
    })
    return Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Existing note",
        look: "none",
        focusNote: "start"
      })

      yield* play.expect(HtmlLocator.role("textbox", { name: "Note" }))
        .toBeFocused()
      const selectCalls = calls.filter((call) => call.operation === "select")
      expect(selectCalls).toHaveLength(1)
      expect(selectCalls[0]?.options).toMatchObject({ start: 0 })
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestHost.layer(), hostLayer))
    )
  })

  it.effect("updates its label and hint when the caller changes them", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initialNote: "Draft",
        look: "none",
        label: "Note",
        hint: "Missing text"
      })

      yield* play.expect(HtmlLocator.role("textbox", { name: "Note" }))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "field-description"))
        .toHaveText("Missing text")

      play.root.setProps({
        initialNote: "Draft",
        look: "none",
        label: "Caption",
        hint: "Still missing"
      })
      yield* play.expect(HtmlLocator.role("textbox", { name: "Caption" }))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "field-description"))
        .toHaveText("Still missing")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
