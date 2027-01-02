import { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Button } from "@easter-review-desk/ui-button/button"
import { Tooltip } from "@easter-review-desk/ui-tooltip/tooltip"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const CLASSES = {
  action: "review-desk-mark-editor-action",
  button: "review-desk-mark-editor-action-button"
} as const

const ICON_ATTRIBUTES = {
  xmlns: "http://www.w3.org/2000/svg",
  width: "24",
  height: "24",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const

const PENCIL_CLASS = "lucide lucide-pencil"
const TRASH_CLASS = "lucide lucide-trash lucide-trash-2"

const ACTION_BUTTON_ATTRIBUTES = {
  "data-variant": "ghost",
  "data-size": "icon-sm"
} as const

const PENCIL_ATTRIBUTES = {
  ...ICON_ATTRIBUTES,
  "data-icon": "inline-start"
} as const

const PENCIL_OUTLINE_PATH =
  "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"
const PENCIL_HANDLE_PATH = "m15 5 4 4"

const TRASH_LEFT_LINE_PATH = "M10 11v6"
const TRASH_RIGHT_LINE_PATH = "M14 11v6"
const TRASH_CAN_PATH = "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"
const TRASH_LID_PATH = "M3 6h18"
const TRASH_HANDLE_PATH = "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"

const pencilIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .class(PENCIL_CLASS)
    .attrs(PENCIL_ATTRIBUTES)
    .children(
      h.path.attr("d", PENCIL_OUTLINE_PATH),
      h.path.attr("d", PENCIL_HANDLE_PATH)
    )

const trashIcon = <Message>(h: Html.H<Message>) =>
  h.svg.class(TRASH_CLASS).attrs(ICON_ATTRIBUTES).children(
    h.path.attr("d", TRASH_LEFT_LINE_PATH),
    h.path.attr("d", TRASH_RIGHT_LINE_PATH),
    h.path.attr("d", TRASH_CAN_PATH),
    h.path.attr("d", TRASH_LID_PATH),
    h.path.attr("d", TRASH_HANDLE_PATH)
  )

export const EditMarkButtonProps = Schema.Struct({
  marker: Marker,
  label: Schema.String,
  tooltip: Schema.String,
  disabled: Schema.optional(Schema.Boolean)
})

export type EditMarkButtonProps = typeof EditMarkButtonProps.Type

export const EditMarkButtonEvents = UiSchema.TaggedEnum({
  RequestedEdit: { markerId: Schema.String }
})

export type EditMarkButtonEvents = typeof EditMarkButtonEvents.Type

const EditMarkButtonMessage = UiSchema.TaggedEnum({ Pressed: {} })

/**
 * The button that asks the parent to edit a mark. It keeps the original ghost
 * icon button with the Lucide pencil and the shared tooltip, and emits
 * `RequestedEdit` with the marker id instead of changing any state itself.
 */
export const EditMarkButton = Html.component({
  name: "EditMarkButton",
  props: EditMarkButtonProps,
  model: Schema.Null,
  message: EditMarkButtonMessage,
  events: EditMarkButtonEvents
}).make({
  init: () => null,
  update: {
    Pressed: ($) =>
      $.props.disabled === true
        ? $.model
        : $.emit(
            EditMarkButtonEvents.RequestedEdit({
              markerId: $.props.marker.id
            })
          )
  },
  view: (h) => {
    const disabled = h.props.disabled === true
    return Tooltip(h, {
      props: {},
      onEmit: {
        Opened: () => undefined,
        Closed: () => undefined
      },
      view: (tooltip) =>
        h.span.class(CLASSES.action).children(
          Button(h, {
            element: tooltip.trigger(h.button),
            props: { type: "button", disabled },
            onPress: EditMarkButtonMessage.Pressed()
          })
            .class(CLASSES.button)
            .attrs(ACTION_BUTTON_ATTRIBUTES)
            .attr("aria-label", h.props.label)
            .children(pencilIcon(h)),
          tooltip.positioner(h.div).children(
            tooltip.popup(h.div).children(
              tooltip.arrow(h.div),
              h.props.tooltip
            )
          )
        )
    })
  }
})

export const DeleteMarkButtonProps = Schema.Struct({
  reviewId: Schema.String,
  marker: Marker,
  label: Schema.String,
  tooltip: Schema.String,
  disabled: Schema.optional(Schema.Boolean)
})

export type DeleteMarkButtonProps = typeof DeleteMarkButtonProps.Type

export const DeleteMarkButtonEvents = UiSchema.TaggedEnum({
  RequestedDelete: {
    reviewId: Schema.String,
    markerId: Schema.String
  }
})

export type DeleteMarkButtonEvents = typeof DeleteMarkButtonEvents.Type

const DeleteMarkButtonMessage = UiSchema.TaggedEnum({ Pressed: {} })

/**
 * The button that asks the parent to delete a mark. It keeps the original
 * ghost icon button with the Lucide trash icon and the shared tooltip, and
 * emits `RequestedDelete` with the review and marker ids.
 */
export const DeleteMarkButton = Html.component({
  name: "DeleteMarkButton",
  props: DeleteMarkButtonProps,
  model: Schema.Null,
  message: DeleteMarkButtonMessage,
  events: DeleteMarkButtonEvents
}).make({
  init: () => null,
  update: {
    Pressed: ($) =>
      $.props.disabled === true
        ? $.model
        : $.emit(
            DeleteMarkButtonEvents.RequestedDelete({
              reviewId: $.props.reviewId,
              markerId: $.props.marker.id
            })
          )
  },
  view: (h) => {
    const disabled = h.props.disabled === true
    return Tooltip(h, {
      props: {},
      onEmit: {
        Opened: () => undefined,
        Closed: () => undefined
      },
      view: (tooltip) =>
        h.span.class(CLASSES.action).children(
          Button(h, {
            element: tooltip.trigger(h.button),
            props: { type: "button", disabled },
            onPress: DeleteMarkButtonMessage.Pressed()
          })
            .class(CLASSES.button)
            .attrs(ACTION_BUTTON_ATTRIBUTES)
            .attr("aria-label", h.props.label)
            .children(trashIcon(h)),
          tooltip.positioner(h.div).children(
            tooltip.popup(h.div).children(
              tooltip.arrow(h.div),
              h.props.tooltip
            )
          )
        )
    })
  }
})
