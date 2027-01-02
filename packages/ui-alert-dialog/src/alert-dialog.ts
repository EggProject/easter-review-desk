import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { AlertDialog as KitAlertDialog } from "effect/ui/kit"
import { Button } from "@easter-review-desk/ui-button/button"

export const AlertDialogSize = Schema.Literals(["default", "sm"])

export type AlertDialogSize = typeof AlertDialogSize.Type

export const AlertDialogProps = Schema.Struct({
  open: Schema.Boolean,
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  cancel: Schema.NonEmptyString,
  confirm: Schema.NonEmptyString,
  disabled: Schema.optional(Schema.Boolean),
  size: Schema.optional(AlertDialogSize),
  finalFocus: Schema.optional(Schema.Boolean)
})

export type AlertDialogProps = typeof AlertDialogProps.Type

export const AlertDialogEvents = UiSchema.TaggedEnum({
  Cancelled: {},
  Confirmed: {},
  Settled: { open: Schema.Boolean }
})

export type AlertDialogEvents = typeof AlertDialogEvents.Type

const AlertDialogMessage = UiSchema.TaggedEnum({
  RequestedCloseAlertDialog: {},
  ClickedConfirm: {},
  SettledAlertDialog: { open: Schema.Boolean }
})

const classOf = (slot: string) => "review-desk-" + slot

export const AlertDialog = Html.component({
  name: "AlertDialog",
  props: AlertDialogProps,
  model: Schema.Null,
  message: AlertDialogMessage,
  events: AlertDialogEvents
}).make({
  init: () => null,
  update: {
    RequestedCloseAlertDialog: ($) =>
      $.props.disabled === true
        ? $.model
        : $.emit(AlertDialogEvents.Cancelled()),
    ClickedConfirm: ($) =>
      $.props.disabled === true
        ? $.model
        : $.emit(AlertDialogEvents.Confirmed()),
    SettledAlertDialog: ($, { open }) =>
      $.emit(AlertDialogEvents.Settled({ open }))
  },
  view: (h) => {
    const disabled = h.props.disabled === true
    const size = h.props.size ?? "default"
    return KitAlertDialog(h, {
      props: {
        open: h.props.open,
        ...(h.props.finalFocus === undefined
          ? {}
          : { finalFocus: h.props.finalFocus })
      },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => AlertDialogMessage.RequestedCloseAlertDialog(),
        Settled: ({ open }) => AlertDialogMessage.SettledAlertDialog({ open })
      },
      view: (dialog) =>
        h.div
          .class(classOf("alert-dialog"))
          .attr("data-slot", "alert-dialog")
          .children(
            dialog.portal(
              h.div
                .class(classOf("alert-dialog-portal"))
                .attr("data-slot", "alert-dialog-portal")
            )?.children(
              dialog.backdrop(
                h.div
                  .class(classOf("alert-dialog-overlay"))
                  .attr("data-slot", "alert-dialog-overlay")
              ),
              dialog.popup(
                h.div
                  .class(classOf("alert-dialog-content"))
                  .attrs({
                    "data-slot": "alert-dialog-content",
                    "data-size": size
                  })
              ).children(
                h.div
                  .class(classOf("alert-dialog-header"))
                  .attr("data-slot", "alert-dialog-header")
                  .children(
                    dialog.title(
                      h.h2
                        .class(classOf("alert-dialog-title"))
                        .attr("data-slot", "alert-dialog-title")
                    ).children(h.props.title),
                    dialog.description(
                      h.p
                        .class(classOf("alert-dialog-description"))
                        .attr("data-slot", "alert-dialog-description")
                    ).children(h.props.description)
                  ),
                h.div
                  .class(classOf("alert-dialog-footer"))
                  .attr("data-slot", "alert-dialog-footer")
                  .children(
                    Button(h, {
                      element: dialog.initialFocus(dialog.close(h.button)),
                      variant: "outline",
                      props: disabled ? { disabled: true } : undefined
                    })
                      .class(classOf("alert-dialog-cancel"))
                      .attr("data-slot", "alert-dialog-cancel")
                      .children(h.props.cancel),
                    Button(h, {
                      onPress: AlertDialogMessage.ClickedConfirm(),
                      props: disabled ? { disabled: true } : undefined
                    })
                      .class(classOf("alert-dialog-action"))
                      .attr("data-slot", "alert-dialog-action")
                      .children(h.props.confirm)
                  )
              )
            )
          )
    })
  }
})
