import { Schema, Struct } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Dialog, DialogDismissReason, DialogProps } from "effect/ui/kit"

export const SheetSide = Schema.Literals(["top", "right", "bottom", "left"])

export type SheetSide = typeof SheetSide.Type

export const SheetProps = Schema.Struct({
  ...DialogProps.fields,
  side: Schema.optional(SheetSide)
})

export type SheetProps = typeof SheetProps.Type

export const SheetEvents = UiSchema.TaggedEnum({
  RequestedOpen: { triggerId: Schema.NullOr(Schema.String) },
  RequestedClose: { reason: DialogDismissReason },
  Settled: { open: Schema.Boolean }
})

export type SheetEvents = typeof SheetEvents.Type

const SheetMessage = UiSchema.TaggedEnum({
  RequestedOpenDialog: { triggerId: Schema.NullOr(Schema.String) },
  RequestedCloseDialog: { reason: DialogDismissReason },
  SettledDialog: { open: Schema.Boolean }
})

const dialogPropsOf = Struct.omit(["side"]) satisfies (
  props: SheetProps
) => DialogProps

export const Sheet = Html.component({
  name: "Sheet",
  props: SheetProps,
  model: Schema.Null,
  message: SheetMessage,
  events: SheetEvents
}).make({
  init: () => null,
  update: {
    RequestedOpenDialog: ($, { triggerId }) =>
      $.emit(SheetEvents.RequestedOpen({ triggerId })),
    RequestedCloseDialog: ($, { reason }) =>
      $.emit(SheetEvents.RequestedClose({ reason })),
    SettledDialog: ($, { open }) => $.emit(SheetEvents.Settled({ open }))
  },
  parts: (p) => {
    const side = p.props.side ?? "right"
    return p.child(Dialog, {
      props: dialogPropsOf(p.props),
      onEmit: {
        RequestedOpen: ({ triggerId }) =>
          SheetMessage.RequestedOpenDialog({ triggerId }),
        RequestedClose: ({ reason }) =>
          SheetMessage.RequestedCloseDialog({ reason }),
        Settled: ({ open }) => SheetMessage.SettledDialog({ open })
      },
      parts: (dialog) => ({
        ...dialog,
        trigger: p.part(dialog.trigger, (b) =>
          b.class("review-desk-sheet-trigger").attr("data-slot", "sheet-trigger")),
        portal: p.part(dialog.portal, (b) =>
          b.attr("data-slot", "sheet-portal")),
        backdrop: p.part(dialog.backdrop, (b) =>
          b.class("review-desk-sheet-overlay").attr(
            "data-slot",
            "sheet-overlay"
          )),
        popup: p.part(dialog.popup, (b) =>
          b.class("review-desk-sheet-content").attrs({
            "data-slot": "sheet-content",
            "data-side": side
          })),
        title: p.part(dialog.title, (b) =>
          b.class("review-desk-sheet-title").attr("data-slot", "sheet-title")),
        description: p.part(dialog.description, (b) =>
          b.class("review-desk-sheet-description").attr(
            "data-slot",
            "sheet-description"
          )),
        close: p.part(dialog.close, (b) =>
          b.class("review-desk-sheet-close").attr("data-slot", "sheet-close"))
      })
    })
  }
})

export const SheetHeader = <M>(h: Html.H<M>) =>
  h.div.class("review-desk-sheet-header").attr("data-slot", "sheet-header")

export const SheetFooter = <M>(h: Html.H<M>) =>
  h.div.class("review-desk-sheet-footer").attr("data-slot", "sheet-footer")
