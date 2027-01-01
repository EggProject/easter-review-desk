import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Dialog } from "effect/ui/kit"
import { Button } from "@easter-review-desk/ui-button/button"

const DeskDialogProps = Schema.Struct({
  trigger: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  cancel: Schema.NonEmptyString,
  confirm: Schema.NonEmptyString
})

const DeskDialogModel = Schema.Struct({
  open: Schema.Boolean
})

const DeskDialogMessage = UiSchema.TaggedEnum({
  RequestedOpenDialog: {},
  RequestedCloseDialog: {}
})

/**
 * A confirmation dialog that both review clients share. The caller supplies
 * its already translated labels; the component owns only the open state and
 * closes without emitting events or changing business data.
 */
export const DeskDialog = Html.component({
  name: "DeskDialog",
  props: DeskDialogProps,
  model: DeskDialogModel,
  message: DeskDialogMessage
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpenDialog: ($) => $.evolve({ open: true }),
    RequestedCloseDialog: ($) => $.evolve({ open: false })
  },
  view: (h, model) => {
    const { trigger, title, description, cancel, confirm } = h.props
    return Dialog(h, {
      props: { open: model.open },
      onEmit: {
        RequestedOpen: () => DeskDialogMessage.RequestedOpenDialog(),
        RequestedClose: () => DeskDialogMessage.RequestedCloseDialog(),
        Settled: () => undefined
      },
      view: (dialog) =>
        h.div.class("desk-dialog").children(
          Button(h, { element: dialog.trigger(h.button) }).children(trigger),
          dialog.portal(h.div)?.children(
            dialog.backdrop(h.div.class("desk-dialog-backdrop")),
            dialog.viewport(h.div.class("desk-dialog-viewport")).children(
              dialog.popup(h.div.class("desk-dialog-popup")).children(
                h.div.class("desk-dialog-header").children(
                  dialog.title(h.h2.class("desk-dialog-title")).children(title),
                  dialog.description(h.p.class("desk-dialog-description")).children(description)
                ),
                h.div.class("desk-dialog-actions").attr("data-slot", "dialog-footer").children(
                  Button(h, {
                    element: dialog.initialFocus(dialog.close(h.button)),
                    variant: "outline"
                  }).children(cancel),
                  Button(h, { element: dialog.close(h.button) }).children(confirm)
                )
              )
            )
          )
        )
    })
  }
})
