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
import { Html } from "effect/ui/html"
import { trashIcon } from "./icons.ts"
import {
  isMarkCardColor,
  MarkCardColor,
  MarkCardEvents,
  MarkCardLabels,
  MarkCardMessage,
  MarkCardProps
} from "./schema.ts"

export {
  isMarkCardColor,
  MarkCardColor,
  MarkCardEvents,
  MarkCardItem,
  MarkCardLabels,
  MarkCardProps
} from "./schema.ts"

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

const MARK_SLOT = "mark" as const
const PREVIEW_SLOT = "mark-preview" as const
const MARK_ID_ATTRIBUTE = "data-mark-id" as const
const MARK_KIND_ATTRIBUTE = "data-mark-kind" as const
const COLOR_GROUP = "mark-colors" as const
const COLOR_ID_PREFIX = "color-" as const
const NOTE_ID_PREFIX = "note-" as const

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
