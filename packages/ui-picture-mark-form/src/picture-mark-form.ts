import { Button } from "@easter-review-desk/ui-button/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import {
  MarkColor,
  MarkColorPicker,
  MarkColorPickerProps
} from "@easter-review-desk/ui-mark-color-picker/mark-color-picker"
import {
  MarkShape,
  MarkShapePicker,
  MarkShapePickerProps
} from "@easter-review-desk/ui-mark-shape-picker/mark-shape-picker"
import { Textarea } from "@easter-review-desk/ui-textarea/textarea"
import { Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"

const CLASSES = {
  root: "review-desk-picture-mark-form",
  controls: "review-desk-picture-mark-form-controls",
  look: "review-desk-picture-mark-form-look",
  actions: "review-desk-picture-mark-form-actions"
} as const

const FORM_REFERENCE = "PictureMarkFormElement"
const NOTE_REFERENCE = "PictureMarkFormNote"
const NOTE_IDENTIFIER = "picture-mark-note"

export const PictureMarkFormEvents = UiSchema.TaggedEnum({
  ChangedNote: { note: Schema.String },
  ChangedColor: { color: MarkColor },
  ChangedShape: { shape: MarkShape },
  RequestedSave: {
    note: Schema.String,
    color: Schema.optional(MarkColor),
    shape: Schema.optional(MarkShape)
  },
  RequestedCancel: {}
})

export type PictureMarkFormEvents = typeof PictureMarkFormEvents.Type

export const PictureMarkFormProps = Schema.Struct({
  label: Schema.String,
  hint: Schema.optional(Schema.String),
  note: Schema.String,
  saveLabel: Schema.String,
  cancelLabel: Schema.String,
  cancelKey: Schema.String,
  canSave: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean),
  focusNote: Schema.optional(Schema.Literals(["start", "end"])),
  colorPicker: Schema.optional(MarkColorPickerProps),
  shapePicker: Schema.optional(MarkShapePickerProps)
})

export type PictureMarkFormProps = typeof PictureMarkFormProps.Type

const PictureMarkFormElement = Html.ref(FORM_REFERENCE, "form")

const PictureMarkFormNote = Html.ref(NOTE_REFERENCE, "textarea")

/**
 * The shared picture mark form of the web application and the Chrome
 * extension. The caller owns the note, color and shape, supplying them as
 * props and handling the emitted change, save and cancel events. The form
 * reveals itself on mount, optionally focuses the note, cancels on the
 * caller's cancel key outside composition, and disables its fields and Save
 * button while sending while keeping Cancel usable.
 */
export const PictureMarkForm = Html.component({
  name: "PictureMarkForm",
  props: PictureMarkFormProps,
  model: Schema.Struct({}),
  message: PictureMarkFormEvents,
  events: PictureMarkFormEvents
}).make({
  init: ($) => {
    const scrolled = $.set({}).run(
      HtmlCommand.scrollIntoView(
        PictureMarkFormElement,
        () => Component.noop,
        { block: "nearest" }
      )
    )
    const focusNote = $.props.focusNote
    if (focusNote === undefined) return scrolled
    const noteLength = $.props.note.length
    return scrolled.run(
      HtmlCommand.focus(PictureMarkFormNote, () => Component.noop, {
        preventScroll: true
      }),
      HtmlCommand.select(PictureMarkFormNote, () => Component.noop, {
        start: focusNote === "end" ? noteLength : 0
      })
    )
  },
  update: ($, message) => $.emit(message),
  view: (h) => {
    const props = h.props
    const disabled = props.disabled === true
    const canSave = props.canSave !== false
    const noteId = h.id(NOTE_IDENTIFIER)
    const hintId = noteId + "-hint"
    const hint = props.hint === "" ? undefined : props.hint
    const colorPicker = props.colorPicker
    const shapePicker = props.shapePicker
    const hasLook = colorPicker !== undefined || shapePicker !== undefined
    const saveDisabled = disabled || !canSave || props.note.trim() === ""
    const requestSave = (): PictureMarkFormEvents | undefined =>
      saveDisabled
        ? undefined
        : PictureMarkFormEvents.RequestedSave({
            note: props.note,
            ...(colorPicker === undefined
              ? {}
              : { color: colorPicker.color }),
            ...(shapePicker === undefined
              ? {}
              : { shape: shapePicker.shape })
          })
    return h.form
      .ref(PictureMarkFormElement)
      .class(CLASSES.root)
      .on("submit", () => requestSave())
      .children(
        FieldGroup(h).children(
          Field(h, { disabled }).children(
            FieldLabel(h, { htmlFor: noteId }).children(props.label),
            Textarea(h, {
              props: { value: props.note, disabled },
              onUpdate: ({ value }) =>
                PictureMarkFormEvents.ChangedNote({ note: value })
            })
              .ref(PictureMarkFormNote)
              .attr("id", noteId)
              .attr(
                "aria-describedby",
                hint === undefined ? undefined : hintId
              )
              .on(
                "keydown",
                ({ key, composing }) =>
                  key === props.cancelKey && !composing
                    ? PictureMarkFormEvents.RequestedCancel()
                    : undefined,
                { preventDefault: true }
              ),
            hint === undefined
              ? undefined
              : FieldDescription(h).attr("id", hintId).children(hint)
          )
        ),
        h.div.class(CLASSES.controls).children(
          hasLook
            ? h.fieldset
              .class(CLASSES.look)
              .attr("disabled", disabled ? "" : undefined)
              .children(
                shapePicker === undefined
                  ? undefined
                  : MarkShapePicker(h, {
                      props: shapePicker,
                      onEmit: {
                        ChangedShape: ({ shape }) =>
                          PictureMarkFormEvents.ChangedShape({ shape })
                      }
                    }),
                colorPicker === undefined
                  ? undefined
                  : MarkColorPicker(h, {
                      props: colorPicker,
                      onEmit: {
                        ChangedColor: ({ color }) =>
                          PictureMarkFormEvents.ChangedColor({ color })
                      }
                    })
              )
            : undefined,
          h.div.class(CLASSES.actions).children(
            Button(h, {
              props: { type: "submit", disabled: saveDisabled }
            }).children(props.saveLabel),
            Button(h, {
              variant: "outline",
              props: { type: "button" },
              onPress: PictureMarkFormEvents.RequestedCancel()
            }).children(props.cancelLabel)
          )
        )
      )
  }
})
