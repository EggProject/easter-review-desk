import { Button } from "@easter-review-desk/ui-button/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import { Textarea } from "@easter-review-desk/ui-textarea/textarea"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const CANCEL_VARIANT = "ghost"

const CLASSES = {
  root: "review-desk-frame-comment",
  saved: "review-desk-frame-comment-saved",
  title: "review-desk-frame-comment-title",
  text: "review-desk-frame-comment-text",
  form: "review-desk-frame-comment-form",
  actions: "review-desk-frame-comment-actions",
  cancel: "review-desk-frame-comment-cancel"
} as const

const FIELD_IDENTIFIER = "frame-comment"

/**
 * The localized texts the caller supplies to the frame comment control. The
 * package carries no translations.
 */
export const FrameCommentLabels = Schema.Struct({
  title: Schema.String,
  hint: Schema.String,
  save: Schema.String,
  cancel: Schema.String
})

export type FrameCommentLabels = typeof FrameCommentLabels.Type

export const FrameCommentProps = Schema.Struct({
  saved: Schema.String,
  text: Schema.String,
  waiting: Schema.Boolean,
  disabled: Schema.optional(Schema.Boolean),
  labels: FrameCommentLabels,
  cancelKey: Schema.String
})

export type FrameCommentProps = typeof FrameCommentProps.Type

export const FrameCommentEvents = UiSchema.TaggedEnum({
  ChangedText: { text: Schema.String },
  RequestedSave: {},
  RequestedCancel: {}
})

export type FrameCommentEvents = typeof FrameCommentEvents.Type

const FrameCommentMessage = UiSchema.TaggedEnum({
  ChangedInput: { value: Schema.String },
  Submitted: {},
  RequestedCancel: {}
})

const FrameCommentModel = Schema.Struct({
  whitespaceEdit: Schema.NullOr(
    Schema.Struct({
      saved: Schema.String,
      text: Schema.String
    })
  )
})

type FrameCommentModel = typeof FrameCommentModel.Type

const displayedText = (
  props: FrameCommentProps,
  model: FrameCommentModel
): string =>
  props.text === props.saved &&
  model.whitespaceEdit !== null &&
  model.whitespaceEdit.saved === props.saved
    ? model.whitespaceEdit.text
    : props.text

/**
 * The comment of a whole picture of a batch review. While the review waits
 * for the user the component shows the shared field, text area and buttons
 * for editing the comment; otherwise it shows the saved comment as a
 * labelled section, or nothing when no comment is saved. The caller owns the
 * comment text and handles every change, save and cancel event. A
 * whitespace-only edit that the parent discards as equal to the saved text
 * stays visible in the field until the text or the saved value changes.
 */
export const FrameComment = Html.component({
  name: "FrameComment",
  props: FrameCommentProps,
  model: FrameCommentModel,
  message: FrameCommentMessage,
  events: FrameCommentEvents,
  restore: false
}).make({
  init: () => ({ whitespaceEdit: null }),
  update: {
    ChangedInput: ($, { value }) => {
      const whitespaceEdit =
        value.trim() === $.props.saved
          ? { saved: $.props.saved, text: value }
          : null
      return $.evolve({ whitespaceEdit }).emit(
        FrameCommentEvents.ChangedText({ text: value })
      )
    },
    Submitted: ($) => {
      const text = displayedText($.props, $.model)
      if (
        $.props.disabled === true ||
        text.trim() === "" ||
        text.trim() === $.props.saved
      ) {
        return $.model
      }
      return $.emit(FrameCommentEvents.RequestedSave())
    },
    RequestedCancel: ($) => {
      const text = displayedText($.props, $.model)
      if (text.trim() === $.props.saved) return $.model
      return $.emit(FrameCommentEvents.RequestedCancel())
    }
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const text = displayedText(props, model)
    const dirty = text.trim() !== props.saved
    const disabled = props.disabled === true
    const fieldId = h.id(FIELD_IDENTIFIER)
    if (!props.waiting) {
      return h.div.class(CLASSES.root).children(
        props.saved
          ? h.section
              .class(CLASSES.saved)
              .attr("aria-labelledby", fieldId)
              .children(
                h.h2.class(CLASSES.title).attr("id", fieldId).children(
                  labels.title
                ),
                h.p.class(CLASSES.text).children(props.saved)
              )
          : undefined
      )
    }
    const hintId = fieldId + "-hint"
    const saveDisabled = disabled || !dirty || text.trim() === ""
    return h.div.class(CLASSES.root).children(
      h.form
        .class(CLASSES.form)
        .on("submit", () =>
          disabled || !dirty || text.trim() === ""
            ? undefined
            : FrameCommentMessage.Submitted()
        )
        .children(
          FieldGroup(h).children(
            Field(h, { disabled }).children(
              FieldLabel(h, { htmlFor: fieldId }).children(labels.title),
              Textarea(h, {
                props: { value: text, disabled },
                onUpdate: ({ value }) =>
                  FrameCommentMessage.ChangedInput({ value })
              })
                .attr("id", fieldId)
                .attr("aria-describedby", hintId)
                .on(
                  "keydown",
                  ({ key, composing }) =>
                    dirty && key === props.cancelKey && !composing
                      ? FrameCommentMessage.RequestedCancel()
                      : undefined,
                  { preventDefault: true }
                ),
              FieldDescription(h).attr("id", hintId).children(labels.hint)
            )
          ),
          h.div.class(CLASSES.actions).children(
            Button(h, {
              variant: "outline",
              props: { type: "submit", disabled: saveDisabled }
            }).children(labels.save),
            dirty
              ? Button(h, {
                  props: { type: "button", disabled },
                  onPress: FrameCommentMessage.RequestedCancel()
                })
                  .class(CLASSES.cancel)
                  .attr("data-variant", CANCEL_VARIANT)
                  .children(labels.cancel)
              : undefined
          )
        )
    )
  }
})
