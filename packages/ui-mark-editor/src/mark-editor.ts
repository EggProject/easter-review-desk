import { Marker, MarkColor, MarkShape } from "@easter-review-desk/domain-schemas/mark"
import { markerColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { markerShape } from "@easter-review-desk/review-state/lib/mark-view"
import { MarkColorNames } from "@easter-review-desk/ui-mark-color-picker/mark-color-picker"
import { MarkShapeNames } from "@easter-review-desk/ui-mark-shape-picker/mark-shape-picker"
import { PictureMarkForm } from "@easter-review-desk/ui-picture-mark-form/picture-mark-form"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

export {
  DeleteMarkButton,
  DeleteMarkButtonEvents,
  DeleteMarkButtonProps,
  EditMarkButton,
  EditMarkButtonEvents,
  EditMarkButtonProps
} from "./actions.ts"

/**
 * The localized labels and picker names the caller supplies to a mark editor.
 * The package holds no translations and no configuration.
 */
export const MarkEditorLabels = Schema.Struct({
  note: Schema.String,
  color: Schema.String,
  colorNames: MarkColorNames,
  shape: Schema.String,
  shapeNames: MarkShapeNames,
  save: Schema.String,
  cancel: Schema.String
})

export type MarkEditorLabels = typeof MarkEditorLabels.Type

const LOOK_NONE = "none" as const
const LOOK_COLOR = "color" as const
const LOOK_COLOR_AND_SHAPE = "color-and-shape" as const
const NOTE_FOCUS_END = "end" as const

export const MarkEditorLook = Schema.Literals([
  LOOK_NONE,
  LOOK_COLOR,
  LOOK_COLOR_AND_SHAPE
])

export type MarkEditorLook = typeof MarkEditorLook.Type

export const MarkEditorProps = Schema.Struct({
  reviewId: Schema.String,
  marker: Marker,
  look: Schema.optional(MarkEditorLook),
  labels: MarkEditorLabels,
  cancelKey: Schema.String,
  hint: Schema.optional(Schema.String),
  canSave: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean)
})

export type MarkEditorProps = typeof MarkEditorProps.Type

/**
 * The change an edit requests for a mark. Its shape matches the `MarkChange`
 * of the review state's public mark actions; the parent passes it to
 * `updateMark` and reports any failure with the review state's error helper.
 */
export const MarkChange = Schema.Struct({
  note: Schema.String,
  color: Schema.optional(MarkColor),
  shape: Schema.optional(MarkShape)
})

export type MarkChange = typeof MarkChange.Type

export const MarkEditorEvents = UiSchema.TaggedEnum({
  RequestedSave: {
    reviewId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  },
  RequestedCancel: {}
})

export type MarkEditorEvents = typeof MarkEditorEvents.Type

const MarkEditorMessage = UiSchema.TaggedEnum({
  ChangedNote: { note: Schema.String },
  ChangedColor: { color: MarkColor },
  ChangedShape: { shape: MarkShape },
  RequestedSave: {
    note: Schema.String,
    color: Schema.optional(MarkColor),
    shape: Schema.optional(MarkShape)
  },
  RequestedCancel: {},
  ResetMarker: {}
})

const MarkEditorModel = Schema.Struct({
  note: Schema.String,
  color: MarkColor,
  shape: MarkShape
})

/**
 * The shared editor of one mark. It keeps the note, color and shape in its
 * own model, initialised from the marker and reset when the marker id
 * changes, and renders the shared `PictureMarkForm`. Every picker shown
 * depends on `look`: `none` edits only the note, `color` adds the color
 * picker, and `color-and-shape` adds both. Saving reports the current values
 * in `RequestedSave`; cancelling reports `RequestedCancel`. The component
 * performs no storage or network operation.
 */
export const MarkEditor = Html.component({
  name: "MarkEditor",
  props: MarkEditorProps,
  model: MarkEditorModel,
  message: MarkEditorMessage,
  events: MarkEditorEvents,
  restore: false
}).make({
  init: ($) => ({
    note: $.props.marker.note,
    color: markerColor($.props.marker),
    shape: markerShape($.props.marker)
  }),
  onPropsChange: (props, previous) =>
    props.marker.id === previous.marker.id
      ? undefined
      : MarkEditorMessage.ResetMarker(),
  update: {
    ChangedNote: ($, { note }) => $.evolve({ note }),
    ChangedColor: ($, { color }) => $.evolve({ color }),
    ChangedShape: ($, { shape }) => $.evolve({ shape }),
    RequestedSave: ($, { note, color, shape }) => {
      const look = $.props.look ?? LOOK_NONE
      return $.emit(
        MarkEditorEvents.RequestedSave({
          reviewId: $.props.reviewId,
          markerId: $.props.marker.id,
          change: {
            note,
            ...(look !== LOOK_NONE && color !== undefined ? { color } : {}),
            ...(look === LOOK_COLOR_AND_SHAPE && shape !== undefined
              ? { shape }
              : {})
          }
        })
      )
    },
    RequestedCancel: ($) => $.emit(MarkEditorEvents.RequestedCancel()),
    ResetMarker: ($) =>
      $.evolve({
        note: $.props.marker.note,
        color: markerColor($.props.marker),
        shape: markerShape($.props.marker)
      })
  },
  view: (h, model) => {
    const look = h.props.look ?? LOOK_NONE
    const labels = h.props.labels
    return PictureMarkForm(h, {
      props: {
        label: labels.note,
        ...(h.props.hint === undefined ? {} : { hint: h.props.hint }),
        note: model.note,
        saveLabel: labels.save,
        cancelLabel: labels.cancel,
        cancelKey: h.props.cancelKey,
        ...(h.props.canSave === undefined ? {} : { canSave: h.props.canSave }),
        ...(h.props.disabled === undefined
          ? {}
          : { disabled: h.props.disabled }),
        focusNote: NOTE_FOCUS_END,
        ...(look === LOOK_NONE
          ? {}
          : {
              colorPicker: {
                color: model.color,
                label: labels.color,
                names: labels.colorNames
              }
            }),
        ...(look === LOOK_COLOR_AND_SHAPE
          ? {
              shapePicker: {
                shape: model.shape,
                label: labels.shape,
                names: labels.shapeNames
              }
            }
          : {})
      },
      onEmit: {
        ChangedNote: ({ note }) => MarkEditorMessage.ChangedNote({ note }),
        ChangedColor: ({ color }) => MarkEditorMessage.ChangedColor({ color }),
        ChangedShape: ({ shape }) => MarkEditorMessage.ChangedShape({ shape }),
        RequestedSave: ({ note, color, shape }) =>
          MarkEditorMessage.RequestedSave({
            note,
            ...(color === undefined ? {} : { color }),
            ...(shape === undefined ? {} : { shape })
          }),
        RequestedCancel: () => MarkEditorMessage.RequestedCancel()
      }
    })
  }
})
