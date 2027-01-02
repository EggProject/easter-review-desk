import { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { MarkColor } from "@easter-review-desk/domain-schemas/mark"
import { markerColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Empty, EmptyDescription } from "@easter-review-desk/ui-empty/empty"
import { ItemGroup } from "@easter-review-desk/ui-item/item"
import { MarkColorNames } from "@easter-review-desk/ui-mark-color-picker/mark-color-picker"
import {
  DeleteMarkButton,
  EditMarkButton,
  MarkChange,
  MarkEditor
} from "@easter-review-desk/ui-mark-editor/mark-editor"
import { MarkShapeNames } from "@easter-review-desk/ui-mark-shape-picker/mark-shape-picker"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"

const CLASSES = {
  root: "review-desk-picture-mark-list",
  group: "review-desk-picture-mark-list-group",
  row: "review-desk-picture-mark-list-row",
  item: "review-desk-item",
  rowButton: "review-desk-picture-mark-list-row-button",
  badge: "review-desk-picture-mark-list-badge",
  content: "review-desk-picture-mark-list-content",
  author: "review-desk-picture-mark-list-author",
  note: "review-desk-picture-mark-list-note",
  editorRow: "review-desk-picture-mark-list-editor-row",
  empty: "review-desk-picture-mark-list-empty"
} as const

const MARK_VARIABLE = "var(--mark-"
const MARK_FOREGROUND = "-foreground)"

const ITEM_SLOT = "item" as const
const ROW_SIZE = "sm" as const
const ROW_VARIANT_SELECTED = "muted" as const
const ROW_VARIANT_UNSELECTED = "outline" as const
const EDITOR_LOOK = "color-and-shape" as const
const HEADING_IDENTIFIER = "heading" as const
const KEYDOWN_EVENT = "keydown" as const
const EDIT_ACTION_KEY_SUFFIX = "-edit" as const
const DELETE_ACTION_KEY_SUFFIX = "-delete" as const

function markTheme(color: MarkColor) {
  return {
    "--picture-mark-list-color": MARK_VARIABLE + color + ")",
    "--picture-mark-list-badge-foreground":
      MARK_VARIABLE + color + MARK_FOREGROUND
  }
}

export const PictureMarkRowLabels = Schema.Struct({
  note: Schema.String,
  edit: Schema.String,
  delete: Schema.String
})

export type PictureMarkRowLabels = typeof PictureMarkRowLabels.Type

export const PictureMarkListRow = Schema.Struct({
  marker: Marker,
  label: Schema.optional(Schema.String),
  labels: PictureMarkRowLabels
})

export type PictureMarkListRow = typeof PictureMarkListRow.Type

export const PictureMarkListLabels = Schema.Struct({
  title: Schema.String,
  empty: Schema.String,
  agent: Schema.String,
  user: Schema.String,
  edit: Schema.String,
  delete: Schema.String,
  color: Schema.String,
  colorNames: MarkColorNames,
  shape: Schema.String,
  shapeNames: MarkShapeNames,
  save: Schema.String,
  cancel: Schema.String
})

export type PictureMarkListLabels = typeof PictureMarkListLabels.Type

export const PictureMarkListProps = Schema.Struct({
  rows: Schema.Array(PictureMarkListRow),
  selectedId: Schema.optional(Schema.String),
  reviewId: Schema.optional(Schema.String),
  editingId: Schema.optional(Schema.NullOr(Schema.String)),
  labels: PictureMarkListLabels,
  cancelKey: Schema.String
})

export type PictureMarkListProps = typeof PictureMarkListProps.Type

export const PictureMarkListEvents = UiSchema.TaggedEnum({
  SelectedMark: { id: Schema.String },
  RequestedEdit: { id: Schema.String },
  RequestedDelete: {
    reviewId: Schema.String,
    markerId: Schema.String
  },
  RequestedSave: {
    reviewId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  },
  RequestedCancelEdit: { id: Schema.String }
})

export type PictureMarkListEvents = typeof PictureMarkListEvents.Type

const PictureMarkListMessage = UiSchema.TaggedEnum({
  SelectedMark: { id: Schema.String },
  PressedEdit: { id: Schema.String },
  PressedDelete: {
    reviewId: Schema.String,
    markerId: Schema.String
  },
  SavedMark: {
    reviewId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  },
  CancelledEdit: { id: Schema.String },
  ChangedRows: {}
})

const PictureMarkListModel = Schema.Struct({
  editingId: Schema.NullOr(Schema.String)
})

type PictureMarkListModel = typeof PictureMarkListModel.Type

const rowOf = (
  rows: ReadonlyArray<PictureMarkListRow>,
  id: string
): PictureMarkListRow | undefined =>
  rows.find((row) => row.marker.id === id)

const requestedEditingId = (
  props: PictureMarkListProps,
  model: PictureMarkListModel
): string | null =>
  props.editingId === undefined ? model.editingId : props.editingId

const editingIdOf = (
  props: PictureMarkListProps,
  model: PictureMarkListModel
): string | null => {
  const id = requestedEditingId(props, model)
  return id !== null && rowOf(props.rows, id) !== undefined ? id : null
}

const authorText = (
  row: PictureMarkListRow,
  labels: PictureMarkListLabels
): string => {
  const author = row.marker.author === "agent" ? labels.agent : labels.user
  if (row.label === undefined || row.label === "") return author
  return author + " · " + row.label
}

/**
 * The shared list of picture marks. Rows show the author, the optional side
 * label and the note, select their mark, and, for the review supplied as
 * `reviewId`, expose the edit and delete actions on the user's own marks.
 * The list owns the editing state unless `editingId` is given, replaces the
 * edited row with the shared `MarkEditor`, and reports every action as a
 * typed event. When the edited mark leaves `rows`, the list clears its
 * editing state and reports `RequestedCancelEdit` once. Escape cancels
 * editing outside fields and modals, on the caller's cancel key. Storage and
 * network writes stay with the parent.
 */
export const PictureMarkList = Html.component({
  name: "PictureMarkList",
  props: PictureMarkListProps,
  model: PictureMarkListModel,
  message: PictureMarkListMessage,
  events: PictureMarkListEvents,
  restore: false
}).make({
  init: ($) => ({ editingId: $.props.editingId ?? null }),
  onPropsChange: (props, previous) => {
    if (props.rows === previous.rows || props.editingId === null) return undefined
    // A controlled id may still name the missing row on later renders.
    if (props.editingId !== undefined && rowOf(previous.rows, props.editingId) === undefined) {
      return undefined
    }
    return PictureMarkListMessage.ChangedRows()
  },
  update: {
    SelectedMark: ($, { id }) =>
      $.emit(PictureMarkListEvents.SelectedMark({ id })),
    PressedEdit: ($, { id }) => {
      const editingId = editingIdOf($.props, $.model)
      if ($.props.reviewId === undefined || editingId !== null) return $.model
      const row = rowOf($.props.rows, id)
      if (row === undefined || row.marker.author !== "user") return $.model
      const step = $.props.editingId === undefined
        ? $.evolve({ editingId: id })
        : $.set($.model)
      return step.emit(PictureMarkListEvents.RequestedEdit({ id }))
    },
    PressedDelete: ($, { reviewId, markerId }) => {
      const editingId = editingIdOf($.props, $.model)
      if ($.props.reviewId !== reviewId || editingId !== null) return $.model
      const row = rowOf($.props.rows, markerId)
      if (row === undefined || row.marker.author !== "user") return $.model
      return $.emit(
        PictureMarkListEvents.RequestedDelete({ reviewId, markerId })
      )
    },
    SavedMark: ($, { reviewId, markerId, change }) => {
      const editingId = editingIdOf($.props, $.model)
      if ($.props.reviewId !== reviewId || editingId !== markerId) {
        return $.model
      }
      if (rowOf($.props.rows, markerId) === undefined) return $.model
      const step = $.props.editingId === undefined
        ? $.evolve({ editingId: null })
        : $.set($.model)
      return step.emit(
        PictureMarkListEvents.RequestedSave({ reviewId, markerId, change })
      )
    },
    CancelledEdit: ($, { id }) => {
      const editingId = editingIdOf($.props, $.model)
      if (editingId !== id) return $.model
      const step = $.props.editingId === undefined
        ? $.evolve({ editingId: null })
        : $.set($.model)
      return step.emit(PictureMarkListEvents.RequestedCancelEdit({ id }))
    },
    ChangedRows: ($) => {
      const editingId = requestedEditingId($.props, $.model)
      if (editingId === null || rowOf($.props.rows, editingId) !== undefined) return $.model
      return $.evolve({ editingId: null }).emit(
        PictureMarkListEvents.RequestedCancelEdit({ id: editingId })
      )
    }
  },
  subscriptions: ({ model, props }) => {
    const editingId = editingIdOf(props, model)
    if (editingId === null) return []
    return [
      HtmlSubscription.onDocument(
        KEYDOWN_EVENT,
        ({
          key,
          composing,
          repeat,
          ctrl,
          meta,
          editable,
          defaultPrevented,
          modal
        }) => {
          if (
            composing ||
            repeat ||
            ctrl ||
            meta ||
            editable ||
            defaultPrevented ||
            modal
          ) {
            return undefined
          }
          if (key.toLowerCase() !== props.cancelKey.toLowerCase()) {
            return undefined
          }
          return PictureMarkListMessage.CancelledEdit({ id: editingId })
        },
        { preventDefault: true }
      )
    ]
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const editingId = editingIdOf(props, model)
    const reviewId = props.reviewId
    const headingId = h.id(HEADING_IDENTIFIER)
    const rows = props.rows
    return h.section
      .class(CLASSES.root)
      .attr("aria-labelledby", headingId)
      .children(
        h.h2.attr("id", headingId).children(labels.title),
        rows.length === 0
          ? Empty(h)
              .class(CLASSES.empty)
              .children(EmptyDescription(h).children(labels.empty))
          : ItemGroup(h)
              .class(CLASSES.group)
              .attr("aria-labelledby", headingId)
              .children(
                rows.map((row) => {
                  const marker = row.marker
                  if (reviewId !== undefined && editingId === marker.id) {
                    return h.div
                      .key(marker.id)
                      .class(CLASSES.editorRow)
                      .attr("role", "listitem")
                      .children(
                        MarkEditor(h, {
                          key: marker.id,
                          props: {
                            reviewId,
                            marker,
                            look: EDITOR_LOOK,
                            labels: {
                              note: row.labels.note,
                              color: labels.color,
                              colorNames: labels.colorNames,
                              shape: labels.shape,
                              shapeNames: labels.shapeNames,
                              save: labels.save,
                              cancel: labels.cancel
                            },
                            cancelKey: props.cancelKey
                          },
                          onEmit: {
                            RequestedSave: ({ reviewId, markerId, change }) =>
                              PictureMarkListMessage.SavedMark({
                                reviewId,
                                markerId,
                                change
                              }),
                            RequestedCancel: () =>
                              PictureMarkListMessage.CancelledEdit({
                                id: marker.id
                              })
                          }
                        })
                      )
                  }
                  const selected = props.selectedId === marker.id
                  const color = markerColor(marker)
                  const rowButton = h.button
                    .class(CLASSES.item, CLASSES.rowButton)
                    .attr("type", "button")
                    .attr("data-slot", ITEM_SLOT)
                    .attr(
                      "data-variant",
                      selected ? ROW_VARIANT_SELECTED : ROW_VARIANT_UNSELECTED
                    )
                    .attr("data-size", ROW_SIZE)
                    .attr("aria-current", selected ? "true" : undefined)
                    .on("click", () =>
                      PictureMarkListMessage.SelectedMark({ id: marker.id })
                    )
                    .children(
                      Badge(h)
                        .class(CLASSES.badge)
                        .attr("data-color", color)
                        .style(markTheme(color))
                        .children(String(marker.n)),
                      h.span.class(CLASSES.content).children(
                        h.span.class(CLASSES.author).children(
                          authorText(row, labels)
                        ),
                        h.span.class(CLASSES.note).children(marker.note)
                      )
                    )
                  const actions =
                    reviewId !== undefined && marker.author === "user"
                      ? [
                          EditMarkButton(h, {
                            key: marker.id + EDIT_ACTION_KEY_SUFFIX,
                            props: {
                              marker,
                              label: row.labels.edit,
                              tooltip: labels.edit,
                              disabled: editingId !== null
                            },
                            onEmit: {
                              RequestedEdit: ({ markerId }) =>
                                PictureMarkListMessage.PressedEdit({
                                  id: markerId
                                })
                            }
                          }),
                          DeleteMarkButton(h, {
                            key: marker.id + DELETE_ACTION_KEY_SUFFIX,
                            props: {
                              reviewId,
                              marker,
                              label: row.labels.delete,
                              tooltip: labels.delete,
                              disabled: editingId !== null
                            },
                            onEmit: {
                              RequestedDelete: ({ reviewId, markerId }) =>
                                PictureMarkListMessage.PressedDelete({
                                  reviewId,
                                  markerId
                                })
                            }
                          })
                        ]
                      : []
                  return h.div
                    .key(marker.id)
                    .class(CLASSES.row)
                    .attr("role", "listitem")
                    .children(rowButton, ...actions)
                })
              )
      )
  }
})
