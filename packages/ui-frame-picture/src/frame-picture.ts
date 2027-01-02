import { Frame } from "@easter-review-desk/domain-schemas/media"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import { markersOfFrame } from "@easter-review-desk/review-state/lib/batch-view"
import { pictureMarks } from "@easter-review-desk/review-state/lib/mark-view"
import { MarkChange } from "@easter-review-desk/ui-mark-editor/mark-editor"
import {
  PictureMarkList,
  PictureMarkListLabels,
  PictureMarkRowLabels
} from "@easter-review-desk/ui-picture-mark-list/picture-mark-list"
import {
  MarkerRect,
  MarkPen,
  PictureMarkDraft,
  PictureMarkOverlay
} from "@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const PIXEL_UNIT = "px"

const CLASSES = {
  root: "review-desk-frame-picture",
  picture: "review-desk-frame-picture-picture",
  image: "review-desk-frame-picture-image",
  actions: "review-desk-frame-picture-actions"
} as const

/**
 * The translated labels of one mark of the frame: the accessible name of its
 * overlay button and its list row labels.
 */
export const FramePictureMarkLabels = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  row: PictureMarkRowLabels
})

export type FramePictureMarkLabels = typeof FramePictureMarkLabels.Type

/**
 * The localized texts the caller supplies to the frame picture. The caller
 * formats `picture` from the frame's page and width and supplies one label
 * entry per mark. The package carries no translations.
 */
export const FramePictureLabels = Schema.Struct({
  picture: Schema.String,
  list: PictureMarkListLabels,
  marks: Schema.Array(FramePictureMarkLabels)
})

export type FramePictureLabels = typeof FramePictureLabels.Type

export const FramePictureProps = Schema.Struct({
  review: Batch,
  frame: Frame,
  editing: Schema.Boolean,
  pen: MarkPen,
  draft: Schema.optional(Schema.NullOr(PictureMarkDraft)),
  editingId: Schema.optional(Schema.NullOr(Schema.String)),
  labels: FramePictureLabels,
  cancelKey: Schema.String
})

export type FramePictureProps = typeof FramePictureProps.Type

export const FramePictureEvents = UiSchema.TaggedEnum({
  FinishedDraw: { rect: Schema.NullOr(MarkerRect) },
  PictureSettled: {},
  RequestedEdit: { id: Schema.String },
  RequestedCancelEdit: { id: Schema.String },
  RequestedDelete: {
    reviewId: Schema.String,
    markerId: Schema.String
  },
  RequestedSave: {
    reviewId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  }
})

export type FramePictureEvents = typeof FramePictureEvents.Type

const FramePictureMessage = UiSchema.TaggedEnum({
  SelectedMark: { id: Schema.String },
  ResetSelection: {},
  FinishedDraw: { rect: Schema.NullOr(MarkerRect) },
  PictureSettled: {},
  RequestedEdit: { id: Schema.String },
  RequestedCancelEdit: { id: Schema.String },
  RequestedDelete: {
    reviewId: Schema.String,
    markerId: Schema.String
  },
  RequestedSave: {
    reviewId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  }
})

const FramePictureModel = Schema.Struct({
  selectedId: Schema.NullOr(Schema.String)
})

/**
 * The picture, marks, buttons, form and mark list of one frame of a batch
 * review. The picture is bounded by the frame's original width and its
 * marks are the picture marks of that frame in number order, shared between
 * the mark overlay and the mark list through one selection. While the review
 * waits for the user the caller's buttons are shown and the list offers
 * editing and deletion of the user's marks; the form slot is always placed.
 * Drawing, picture load and error, and every mark action are reported as
 * typed events; storage and translations stay with the caller.
 */
export const FramePicture = Html.component({
  name: "FramePicture",
  props: FramePictureProps,
  model: FramePictureModel,
  message: FramePictureMessage,
  events: FramePictureEvents,
  slots: ["buttons", "form"],
  restore: false
}).make({
  init: () => ({ selectedId: null }),
  onPropsChange: (props, previous) =>
    props.frame.id === previous.frame.id &&
    props.review.id === previous.review.id
      ? undefined
      : FramePictureMessage.ResetSelection(),
  update: {
    SelectedMark: ($, { id }) => $.evolve({ selectedId: id }),
    ResetSelection: ($) => $.evolve({ selectedId: null }),
    FinishedDraw: ($, { rect }) =>
      $.emit(FramePictureEvents.FinishedDraw({ rect })),
    PictureSettled: ($) => $.emit(FramePictureEvents.PictureSettled()),
    RequestedEdit: ($, { id }) =>
      $.emit(FramePictureEvents.RequestedEdit({ id })),
    RequestedCancelEdit: ($, { id }) =>
      $.emit(FramePictureEvents.RequestedCancelEdit({ id })),
    RequestedDelete: ($, { reviewId, markerId }) =>
      $.emit(FramePictureEvents.RequestedDelete({ reviewId, markerId })),
    RequestedSave: ($, { reviewId, markerId, change }) =>
      $.emit(FramePictureEvents.RequestedSave({ reviewId, markerId, change }))
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const review = props.review
    const frame = props.frame
    const waiting = review.status === "waiting-user"
    const marks = pictureMarks(markersOfFrame(review, frame.id))
    const draft = props.draft ?? null
    const entryOf = (id: string) =>
      labels.marks.find((entry) => entry.id === id)
    const names = marks.flatMap((marker) => {
      const entry = entryOf(marker.id)
      return entry === undefined ? [] : [{ id: marker.id, name: entry.name }]
    })
    const rows = marks.map((marker) => ({
      marker,
      labels: entryOf(marker.id)?.row ?? {
        note: labels.list.title,
        edit: labels.list.edit,
        delete: labels.list.delete
      }
    }))
    return h.div.class(CLASSES.root).children(
      h.div
        .class(CLASSES.picture)
        .style({ maxWidth: String(frame.shot.width) + PIXEL_UNIT })
        .children(
          h.img
            .class(CLASSES.image)
            .attr("src", frame.shot.src)
            .attr("alt", labels.picture)
            .on("load", () => FramePictureMessage.PictureSettled())
            .on("error", () => FramePictureMessage.PictureSettled()),
          PictureMarkOverlay(h, {
            props: {
              marks,
              names,
              draft,
              pen: props.pen,
              drawing: props.editing,
              ...(model.selectedId === null
                ? {}
                : { selectedId: model.selectedId }),
              selectable: true
            },
            onEmit: {
              SelectedMark: ({ id }) =>
                FramePictureMessage.SelectedMark({ id }),
              FinishedDrag: ({ rect }) =>
                FramePictureMessage.FinishedDraw({ rect })
            }
          })
        ),
      waiting
        ? h.div.class(CLASSES.actions).children(h.slots.buttons)
        : undefined,
      h.slots.form,
      PictureMarkList(h, {
        props: {
          rows,
          labels: labels.list,
          cancelKey: props.cancelKey,
          ...(model.selectedId === null
            ? {}
            : { selectedId: model.selectedId }),
          ...(waiting ? { reviewId: review.id } : {}),
          ...(props.editingId === undefined
            ? {}
            : { editingId: props.editingId })
        },
        onEmit: (event) => {
          switch (event._tag) {
            case "SelectedMark":
              return FramePictureMessage.SelectedMark({ id: event.id })
            case "RequestedEdit":
              return FramePictureMessage.RequestedEdit({ id: event.id })
            case "RequestedDelete":
              return FramePictureMessage.RequestedDelete({
                reviewId: event.reviewId,
                markerId: event.markerId
              })
            case "RequestedSave":
              return FramePictureMessage.RequestedSave({
                reviewId: event.reviewId,
                markerId: event.markerId,
                change: event.change
              })
            case "RequestedCancelEdit":
              return FramePictureMessage.RequestedCancelEdit({
                id: event.id
              })
          }
        }
      })
    )
  }
})
