import { MarkColor as MarkCardColor } from "@easter-review-desk/domain-schemas/mark"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader
} from "@easter-review-desk/ui-card/card"
import { Field, FieldLabel } from "@easter-review-desk/ui-field/field"
import { Select } from "@easter-review-desk/ui-select/select"
import { Textarea } from "@easter-review-desk/ui-textarea/textarea"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const CLASSES = {
  root: "review-desk-mark-card",
  card: "review-desk-mark-card-card",
  header: "review-desk-mark-card-header",
  heading: "review-desk-mark-card-heading",
  action: "review-desk-mark-card-action",
  color: "review-desk-mark-card-color",
  colorDot: "review-desk-mark-card-color-dot",
  swatch: "review-desk-mark-card-swatch",
  remove: "review-desk-mark-card-remove",
  content: "review-desk-mark-card-content",
  preview: "review-desk-mark-card-preview",
  previewInner: "review-desk-mark-card-preview-inner",
  image: "review-desk-mark-card-image",
  outline: "review-desk-mark-card-outline",
  field: "review-desk-mark-card-field",
  note: "review-desk-mark-card-note"
} as const

export { MarkCardColor }

const KIND_ELEMENT = "element" as const
const KIND_AREA = "area" as const

/**
 * Recognizes one of the five mark colours. Use it before reading a selected
 * colour as a `MarkCardColor`.
 */
export const isMarkCardColor = (value: unknown): value is MarkCardColor =>
  Schema.is(MarkCardColor)(value)

/**
 * The part of a draft mark the card draws: its identifier, kind and
 * normalised rectangle, the captured picture, its natural size, the chosen
 * colour and the note.
 */
export const MarkCardItem = Schema.Struct({
  mark: Schema.Struct({
    id: Schema.NonEmptyString,
    kind: Schema.Literals([KIND_ELEMENT, KIND_AREA]),
    x: Schema.Finite,
    y: Schema.Finite,
    w: Schema.Finite,
    h: Schema.Finite
  }),
  dataUrl: Schema.NonEmptyString,
  width: Schema.Finite,
  height: Schema.Finite,
  color: MarkCardColor,
  note: Schema.String
})

export type MarkCardItem = typeof MarkCardItem.Type

/**
 * Every visible text of a mark card, already translated by the caller.
 * `heading`, `color`, `remove` and `image` include the mark position the
 * caller formats; the five colour names label the select options.
 */
export const MarkCardLabels = Schema.Struct({
  heading: Schema.NonEmptyString,
  color: Schema.NonEmptyString,
  remove: Schema.NonEmptyString,
  image: Schema.NonEmptyString,
  note: Schema.NonEmptyString,
  red: Schema.NonEmptyString,
  blue: Schema.NonEmptyString,
  green: Schema.NonEmptyString,
  yellow: Schema.NonEmptyString,
  purple: Schema.NonEmptyString
})

export type MarkCardLabels = typeof MarkCardLabels.Type

/**
 * Everything the parent controls on a mark card: the mark item, the
 * translated labels and whether a submission is in progress.
 */
export const MarkCardProps = Schema.Struct({
  item: MarkCardItem,
  sending: Schema.Boolean,
  labels: MarkCardLabels
})

export type MarkCardProps = typeof MarkCardProps.Type

/**
 * The intents a mark card reports to the parent. Every event carries the
 * card's mark identifier; a colour change and a note change also carry the
 * new value.
 */
export const MarkCardEvents = UiSchema.TaggedEnum({
  RequestedColorChange: { id: Schema.NonEmptyString, color: MarkCardColor },
  RequestedNoteChange: { id: Schema.NonEmptyString, note: Schema.String },
  RequestedRemove: { id: Schema.NonEmptyString }
})

export type MarkCardEvents = typeof MarkCardEvents.Type

const MarkCardMessage = UiSchema.TaggedEnum({
  RequestedOpenColorSelect: {},
  RequestedCloseColorSelect: {},
  PickedColor: { color: MarkCardColor },
  EditedNote: { note: Schema.String },
  PressedRemove: {}
})

const ROUND_STROKE = "round" as const
const MARK_SLOT = "mark" as const
const PREVIEW_SLOT = "mark-preview" as const
const MARK_ID_ATTRIBUTE = "data-mark-id" as const
const MARK_KIND_ATTRIBUTE = "data-mark-kind" as const
const COLOR_GROUP = "mark-colors" as const
const COLOR_ID_PREFIX = "color-" as const
const NOTE_ID_PREFIX = "note-" as const
const TRASH_ICON_ATTRIBUTES = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.75",
  "stroke-linecap": ROUND_STROKE,
  "stroke-linejoin": ROUND_STROKE,
  "aria-hidden": "true"
} as const
const TRASH_PATH_LEFT = "M10 11v6" as const
const TRASH_PATH_RIGHT = "M14 11v6" as const
const TRASH_PATH_BODY = "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" as const
const TRASH_PATH_LID = "M3 6h18" as const
const TRASH_PATH_HANDLE = "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" as const

const trashIcon = <Message>(h: Html.Tags<Message>) =>
  h.svg.attrs(TRASH_ICON_ATTRIBUTES).children(
    h.path.attr("d", TRASH_PATH_LEFT),
    h.path.attr("d", TRASH_PATH_RIGHT),
    h.path.attr("d", TRASH_PATH_BODY),
    h.path.attr("d", TRASH_PATH_LID),
    h.path.attr("d", TRASH_PATH_HANDLE)
  )

const MARK_VARIABLE_PREFIX = "var(--mark-" as const

const markColorVariable = (color: MarkCardColor) =>
  MARK_VARIABLE_PREFIX + color + ")"

const colorChoices = (labels: MarkCardLabels) =>
  MarkCardColor.literals.map((value) => ({ value, label: labels[value] }))

/**
 * One mark card of the Chrome extension side panel. It shows the captured
 * picture with its selected rectangle, the mark colour select, the note field
 * and the remove button. The parent owns the item and every label; a colour
 * choice, a note edit and a remove press leave the card as typed events
 * carrying the mark identifier. While the parent sends a submission, every
 * control is disabled and starts no action.
 */
export const MarkCard = Html.component({
  name: "MarkCard",
  props: MarkCardProps,
  model: Schema.Struct({ colorOpen: Schema.Boolean }),
  message: MarkCardMessage,
  events: MarkCardEvents
}).make({
  init: () => ({ colorOpen: false }),
  onPropsChange: (props, previous) =>
    props.sending && !previous.sending
      ? MarkCardMessage.RequestedCloseColorSelect()
      : undefined,
  update: {
    RequestedOpenColorSelect: ($) =>
      $.props.sending ? $.model : $.evolve({ colorOpen: true }),
    RequestedCloseColorSelect: ($) => $.evolve({ colorOpen: false }),
    PickedColor: ($, { color }) =>
      $.props.sending
        ? $.model
        : $.emit(
            MarkCardEvents.RequestedColorChange({
              id: $.props.item.mark.id,
              color
            })
          ),
    EditedNote: ($, { note }) =>
      $.props.sending
        ? $.model
        : $.emit(
            MarkCardEvents.RequestedNoteChange({
              id: $.props.item.mark.id,
              note
            })
          ),
    PressedRemove: ($) =>
      $.props.sending
        ? $.model
        : $.emit(MarkCardEvents.RequestedRemove({ id: $.props.item.mark.id }))
  },
  view: (h, model) => {
    const { item, labels, sending } = h.props
    const id = item.mark.id
    const colorId = COLOR_ID_PREFIX + id
    const noteId = NOTE_ID_PREFIX + id
    const colors = colorChoices(labels)
    return h.article
      .class(CLASSES.root)
      .attr("data-slot", MARK_SLOT)
      .attr(MARK_ID_ATTRIBUTE, id)
      .attr(MARK_KIND_ATTRIBUTE, item.mark.kind)
      .children(
        Card(h, "sm")
          .class(CLASSES.card)
          .style({ borderInlineStartColor: markColorVariable(item.color) })
          .children(
            CardHeader(h)
              .class(CLASSES.header)
              .children(
                h.h2
                  .class(CLASSES.heading)
                  .children(labels.heading),
                CardAction(h)
                  .class(CLASSES.action)
                  .children(
                    Select(h, {
                      props: {
                        id: colorId,
                        open: model.colorOpen,
                        items: colors,
                        value: item.color,
                        disabled: sending
                      },
                      onEmit: {
                        RequestedOpen: () =>
                          MarkCardMessage.RequestedOpenColorSelect(),
                        RequestedClose: () =>
                          MarkCardMessage.RequestedCloseColorSelect(),
                        Picked: ({ value }) =>
                          typeof value === "string" &&
                          isMarkCardColor(value)
                            ? MarkCardMessage.PickedColor({ color: value })
                            : undefined,
                        Settled: () => undefined
                      },
                      view: (select) =>
                        h.div.class(CLASSES.color).children(
                          select
                            .trigger({ element: h.button, size: "sm" })
                            .attr("aria-label", labels.color)
                            .children(
                              h.span
                                .class(CLASSES.colorDot)
                                .style({
                                  backgroundColor: markColorVariable(item.color)
                                }),
                              select.value(h.span)
                            ),
                          select.portal(h.div).children(
                            select.content(h.div).children(
                              select.scrollUpButton({ element: h.div }),
                              select.list(h.div).children(
                                select
                                  .group({
                                    element: h.div,
                                    group: COLOR_GROUP
                                  })
                                  .children(
                                    select
                                      .groupLabel({
                                        element: h.div,
                                        group: COLOR_GROUP
                                      })
                                      .attr("hidden", ""),
                                    colors.map(({ value, label }) =>
                                      select
                                        .item({ element: h.div, value })
                                        .children(
                                          select
                                            .itemText(h.div)
                                            .children(
                                              h.span
                                                .class(
                                                  CLASSES.swatch
                                                )
                                                .style({
                                                  backgroundColor:
                                                    markColorVariable(value)
                                                }),
                                              label
                                            ),
                                          select.itemIndicator({
                                            element: h.span,
                                            value
                                          })
                                        )
                                    )
                                  )
                              ),
                              select.scrollDownButton({ element: h.div })
                            )
                          )
                        )
                    }),
                    Button(h, {
                      props: { disabled: sending },
                      onPress: MarkCardMessage.PressedRemove()
                    })
                      .attr("data-slot", "button")
                      .attr("aria-label", labels.remove)
                      .class(CLASSES.remove)
                      .children(trashIcon(h))
                  )
              ),
            CardContent(h)
              .class(CLASSES.content)
              .children(
                h.div
                  .class(CLASSES.preview)
                  .attr("data-slot", PREVIEW_SLOT)
                  .children(
                    h.div
                      .class(CLASSES.previewInner)
                      .children(
                        h.img
                          .class(CLASSES.image)
                          .attr("src", item.dataUrl)
                          .attr("alt", labels.image)
                          .attr("width", String(item.width))
                          .attr("height", String(item.height)),
                        item.mark.w > 0 && item.mark.h > 0
                          ? h.div
                              .class(CLASSES.outline)
                              .attr("aria-hidden", "true")
                              .style({
                                borderColor: markColorVariable(item.color),
                                left: `${String(item.mark.x * 100)}%`,
                                top: `${String(item.mark.y * 100)}%`,
                                width: `${String(item.mark.w * 100)}%`,
                                height: `${String(item.mark.h * 100)}%`
                              })
                          : undefined
                      )
                  ),
                Field(h, { disabled: sending })
                  .class(CLASSES.field)
                  .children(
                    FieldLabel(h, { htmlFor: noteId }).children(labels.note),
                    Textarea(h, {
                      props: { value: item.note, disabled: sending },
                      onUpdate: ({ value }) =>
                        MarkCardMessage.EditedNote({ note: value })
                    })
                      .class(CLASSES.note)
                      .attr("id", noteId)
                      .attr("name", noteId)
                      .attr("autocomplete", "off")
                  )
              )
          )
      )
  }
})
