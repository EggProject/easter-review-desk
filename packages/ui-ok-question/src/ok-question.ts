import { AlertDialog } from "@easter-review-desk/ui-alert-dialog/alert-dialog"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

/**
 * The localized texts the caller supplies to the acceptance confirmation. The
 * caller formats `clearBoth` and `clearMarks` with the mark count in the
 * active language. The package carries no translations.
 */
export const OkQuestionLabels = Schema.Struct({
  clearComment: Schema.String,
  clearBoth: Schema.String,
  clearMarks: Schema.String,
  clearHint: Schema.String,
  cancel: Schema.String,
  confirm: Schema.String
})

export type OkQuestionLabels = typeof OkQuestionLabels.Type

export const OkQuestionProps = Schema.Struct({
  open: Schema.Boolean,
  comment: Schema.optional(Schema.Boolean),
  marks: Schema.optional(Schema.Number),
  pending: Schema.optional(Schema.Boolean),
  labels: OkQuestionLabels
})

export type OkQuestionProps = typeof OkQuestionProps.Type

export const OkQuestionEvents = UiSchema.TaggedEnum({
  Cancelled: {},
  Confirmed: {},
  Settled: { open: Schema.Boolean }
})

export type OkQuestionEvents = typeof OkQuestionEvents.Type

const OkQuestionMessage = UiSchema.TaggedEnum({
  Cancelled: {},
  Confirmed: {},
  Settled: { open: Schema.Boolean }
})

/**
 * The confirmation before a picture is accepted as OK. When the picture has a
 * comment or user marks, the confirmation asks in the caller's translated
 * texts whether to clear them; confirming accepts the picture and cancels
 * leave it unchanged. The shared `AlertDialog` keeps focus inside, focuses
 * Cancel first, disables both answers while a confirmation is pending and
 * reports the end of the close transition through `Settled`, leaving the
 * caller's focus target to the caller just like the original alert dialog.
 */
export const OkQuestion = Html.component({
  name: "OkQuestion",
  props: OkQuestionProps,
  model: Schema.Null,
  message: OkQuestionMessage,
  events: OkQuestionEvents
}).make({
  init: () => null,
  update: {
    Cancelled: ($) =>
      $.props.pending === true
        ? $.model
        : $.emit(OkQuestionEvents.Cancelled()),
    Confirmed: ($) =>
      $.props.pending === true
        ? $.model
        : $.emit(OkQuestionEvents.Confirmed()),
    Settled: ($, { open }) => $.emit(OkQuestionEvents.Settled({ open }))
  },
  view: (h) => {
    const labels = h.props.labels
    const marks = h.props.marks ?? 0
    const question =
      marks === 0
        ? labels.clearComment
        : h.props.comment === true
          ? labels.clearBoth
          : labels.clearMarks
    return AlertDialog(h, {
      props: {
        open: h.props.open,
        title: question,
        description: labels.clearHint,
        cancel: labels.cancel,
        confirm: labels.confirm,
        ...(h.props.pending === true ? { disabled: true } : {}),
        finalFocus: false
      },
      onEmit: {
        Cancelled: () => OkQuestionMessage.Cancelled(),
        Confirmed: () => OkQuestionMessage.Confirmed(),
        Settled: ({ open }) => OkQuestionMessage.Settled({ open })
      }
    })
  }
})
