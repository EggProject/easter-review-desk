import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Button } from "@easter-review-desk/ui-button/button"

const BUTTON_CLASS = "review-desk-enable-notifications"

export const EnableNotificationsProps = Schema.Struct({
  visible: Schema.Boolean,
  label: Schema.NonEmptyString
})
export type EnableNotificationsProps = typeof EnableNotificationsProps.Type

export const EnableNotificationsEvents = UiSchema.TaggedEnum({
  RequestedPermission: {}
})
export type EnableNotificationsEvents = typeof EnableNotificationsEvents.Type

const EnableNotificationsMessage = UiSchema.TaggedEnum({
  PressedEnable: {}
})

export const EnableNotifications = Html.component({
  name: "EnableNotifications",
  props: EnableNotificationsProps,
  model: Schema.Null,
  message: EnableNotificationsMessage,
  events: EnableNotificationsEvents
}).make({
  init: () => null,
  update: {
    PressedEnable: ($) =>
      $.emit(EnableNotificationsEvents.RequestedPermission())
  },
  view: (h) => {
    if (!h.props.visible) {
      return h.span.attr("hidden", "").attr("aria-hidden", "true")
    }
    return Button(h, {
      variant: "outline",
      onPress: EnableNotificationsMessage.PressedEnable()
    })
      .attr("data-slot", "button")
      .class(BUTTON_CLASS)
      .children(h.props.label)
  }
})
