import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { AlertDialog, AlertDialogEvents } from "../src/alert-dialog.ts"
import type { AlertDialogProps } from "../src/alert-dialog.ts"

const hungarian = {
  title: "Biztosan törlöd a piszkozatokat?",
  description: "A törlés nem vonható vissza.",
  cancel: "Mégse",
  confirm: "Törlés"
}

const english = {
  title: "Delete the drafts?",
  description: "This action cannot be undone.",
  cancel: "Cancel",
  confirm: "Delete"
}

const HarnessMessage = UiSchema.TaggedEnum({
  RequestedCloseAlertDialog: {},
  ClickedConfirm: {}
})

const Harness = Html.component({
  name: "AlertDialogHarness",
  model: Schema.Struct({
    open: Schema.Boolean,
    decision: Schema.String
  }),
  message: HarnessMessage,
  events: AlertDialogEvents
}).make({
  init: () => ({ open: true, decision: "pending" }),
  update: {
    RequestedCloseAlertDialog: ($) =>
      $.evolve({ open: false, decision: "cancelled" }).emit(
        AlertDialogEvents.Cancelled()
      ),
    ClickedConfirm: ($) =>
      $.evolve({ open: false, decision: "confirmed" }).emit(
        AlertDialogEvents.Confirmed()
      )
  },
  view: (h, model) =>
    h.div(
      h.p.attr("role", "status").children(model.decision),
      AlertDialog(h, {
        props: {
          open: model.open,
          title: hungarian.title,
          description: hungarian.description,
          cancel: hungarian.cancel,
          confirm: hungarian.confirm
        },
        onEmit: {
          Cancelled: () => HarnessMessage.RequestedCloseAlertDialog(),
          Confirmed: () => HarnessMessage.ClickedConfirm()
        }
      })
    )
})

describe("AlertDialog", () => {
  it.effect(
    "presents a titled and described alert dialog with the cancel button as initial focus",
    () =>
      Effect.gen(function*() {
        const props: AlertDialogProps = { open: true, ...hungarian }
        const play = yield* HtmlPlay.make(AlertDialog, props)
        const dialog = HtmlLocator.role("alertdialog", {
          name: props.title
        })
        const cancel = HtmlLocator.role("button", { name: props.cancel })
        const confirm = HtmlLocator.role("button", { name: props.confirm })

        yield* play.expect(Locator.attr("data-slot", "alert-dialog")).toExist()
        yield* play.expect(dialog).toExist()
        yield* play.expect(dialog).toHaveText(
          [props.title, props.description, props.cancel, props.confirm].join(
            ""
          )
        )
        yield* play
          .expect(
            HtmlLocator.role("heading", { name: props.title, level: 2 })
          )
          .toExist()
        yield* play
          .expect(Locator.attr("data-slot", "alert-dialog-header"))
          .toHaveText(props.title + props.description)
        yield* play
          .expect(Locator.attr("data-slot", "alert-dialog-content"))
          .toHaveAttribute("data-size", "default")
        yield* play
          .expect(Locator.attr("data-slot", "alert-dialog-footer"))
          .toHaveText(props.cancel + props.confirm)
        yield* play
          .expect(Locator.attr("data-slot", "alert-dialog-overlay"))
          .toExist()
        yield* play.expect(cancel).toHaveAttribute("type", "button")
        yield* play.expect(cancel).toHaveAttribute("autofocus")
        yield* play
          .expect(cancel)
          .toHaveAttribute("data-slot", "alert-dialog-cancel")
        yield* play.expect(cancel).toHaveAttribute("data-variant", "outline")
        yield* play.expect(confirm).toHaveAttribute("type", "button")
        yield* play.expect(confirm).toHaveAttribute("autofocus", false)
        yield* play
          .expect(confirm)
          .toHaveAttribute("data-slot", "alert-dialog-action")
        yield* play.expect(confirm).toHaveAttribute("data-variant", "default")
        yield* play
          .expect(Locator.className("review-desk-alert-dialog-cancel"))
          .toExist()
        yield* play
          .expect(Locator.className("review-desk-alert-dialog-action"))
          .toExist()

        const { attrs } = play.root.get(dialog)
        if (attrs === undefined) {
          return yield* Effect.die(
            new Error("AlertDialog: the alert dialog popup must be an element")
          )
        }
        const labelledBy = attrs["aria-labelledby"]
        const describedBy = attrs["aria-describedby"]
        expect(labelledBy).toBeDefined()
        expect(describedBy).toBeDefined()
        if (labelledBy === undefined || describedBy === undefined) return
        yield* play
          .expect(Locator.attr("id", labelledBy))
          .toHaveText(props.title)
        yield* play
          .expect(Locator.attr("id", describedBy))
          .toHaveText(props.description)

        yield* play.click(Locator.attr("data-slot", "alert-dialog-overlay"))
        yield* play.expect(dialog).toExist()
        expect(play.root.emitted).toStrictEqual([])
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("updates its labels and size while open", () =>
    Effect.gen(function*() {
      const props: AlertDialogProps = {
        open: true,
        ...hungarian,
        size: "sm"
      }
      const play = yield* HtmlPlay.make(AlertDialog, props)

      yield* play
        .expect(Locator.attr("data-slot", "alert-dialog-content"))
        .toHaveAttribute("data-size", "sm")
      yield* play
        .expect(HtmlLocator.role("alertdialog", { name: hungarian.title }))
        .toExist()

      const next: AlertDialogProps = { ...props, ...english, size: "default" }
      play.root.setProps(next)

      yield* play
        .expect(HtmlLocator.role("alertdialog", { name: english.title }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("alertdialog", { name: hungarian.title }))
        .toBeAbsent()
      yield* play
        .expect(HtmlLocator.role("heading", { name: english.title, level: 2 }))
        .toExist()
      yield* play.expect(Locator.text(english.description)).toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: english.cancel }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: english.confirm }))
        .toExist()
      yield* play
        .expect(Locator.attr("data-slot", "alert-dialog-content"))
        .toHaveAttribute("data-size", "default")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("disables both decisions while the dialog is pending", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AlertDialog, {
        open: true,
        ...hungarian,
        disabled: true
      })
      const cancel = HtmlLocator.role("button", { name: hungarian.cancel })
      const confirm = HtmlLocator.role("button", { name: hungarian.confirm })

      yield* play.expect(cancel).toBeDisabled()
      yield* play.expect(confirm).toBeDisabled()
      yield* play.expect(cancel).toHaveAttribute("data-disabled")
      yield* play.expect(confirm).toHaveAttribute("data-disabled")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("communicates only the cancelled decision", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const dialog = HtmlLocator.role("alertdialog", {
        name: hungarian.title
      })

      yield* play.expect(dialog).toExist()
      yield* play.click(HtmlLocator.role("button", { name: hungarian.cancel }))

      yield* play.expect(dialog).toBeAbsent()
      yield* play
        .expect(Locator.attr("role", "status"))
        .toHaveText("cancelled")
      expect(play.root.emitted).toStrictEqual([AlertDialogEvents.Cancelled()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("communicates only the confirmed decision", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const dialog = HtmlLocator.role("alertdialog", {
        name: hungarian.title
      })

      yield* play.expect(dialog).toExist()
      yield* play.click(HtmlLocator.role("button", { name: hungarian.confirm }))

      yield* play.expect(dialog).toBeAbsent()
      yield* play
        .expect(Locator.attr("role", "status"))
        .toHaveText("confirmed")
      expect(play.root.emitted).toStrictEqual([AlertDialogEvents.Confirmed()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
