import { describe, expect, it } from "@effect/vitest"
import { Effect, Predicate, Schema } from "effect"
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
  ClickedConfirm: {},
  SettledAlertDialog: { open: Schema.Boolean }
})

const Harness = Html.component({
  name: "AlertDialogHarness",
  model: Schema.Struct({
    open: Schema.Boolean,
    decision: Schema.String,
    closed: Schema.String
  }),
  message: HarnessMessage,
  events: AlertDialogEvents
}).make({
  init: () => ({ open: true, decision: "pending", closed: "not-closed" }),
  update: {
    RequestedCloseAlertDialog: ($) =>
      $.evolve({ open: false, decision: "cancelled" }).emit(
        AlertDialogEvents.Cancelled()
      ),
    ClickedConfirm: ($) =>
      $.evolve({ open: false, decision: "confirmed" }).emit(
        AlertDialogEvents.Confirmed()
      ),
    SettledAlertDialog: ($, { open }) =>
      open
        ? $.emit(AlertDialogEvents.Settled({ open }))
        : $.evolve({ closed: "closed" }).emit(
          AlertDialogEvents.Settled({ open })
        )
  },
  view: (h, model) =>
    h.div(
      h.p.attr("role", "status").children(model.decision),
      h.p.attr("data-role", "closed").children(model.closed),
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
          Confirmed: () => HarnessMessage.ClickedConfirm(),
          Settled: ({ open }) =>
            HarnessMessage.SettledAlertDialog({ open })
        }
      })
    )
})

const finalFocusOf = (args: unknown): boolean | undefined => {
  if (!Predicate.hasProperty(args, "finalFocus")) return undefined
  return Predicate.isBoolean(args.finalFocus) ? args.finalFocus : undefined
}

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

  it.effect("reports the settled state and runs the close action after it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const dialog = HtmlLocator.role("alertdialog", {
        name: hungarian.title
      })
      const cancel = HtmlLocator.role("button", { name: hungarian.cancel })
      const closed = Locator.attr("data-role", "closed")
      const testHost = yield* TestHost.TestHost
      const mount = testHost.host.mounts().find((entry) =>
        entry.mount.name === "TrackDialog"
      )
      if (mount === undefined) {
        return yield* Effect.die(
          new Error("AlertDialog: the dialog did not start its mount")
        )
      }

      yield* play.expect(dialog).toExist()
      yield* play.expect(closed).toHaveText("not-closed")

      mount.answer({ _tag: "ShowedPortal" })
      yield* TestHost.settle
      mount.answer({ _tag: "FinishedTransition", open: true })
      yield* TestHost.settle
      yield* play.expect(closed).toHaveText("not-closed")

      yield* play.click(cancel)
      yield* play.expect(closed).toHaveText("not-closed")

      mount.answer({ _tag: "FinishedTransition", open: false })
      yield* TestHost.settle
      yield* play.expect(closed).toHaveText("closed")
      yield* play.expect(dialog).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        AlertDialogEvents.Settled({ open: true }),
        AlertDialogEvents.Cancelled(),
        AlertDialogEvents.Settled({ open: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("passes the dialog finalFocus setting to the kit", () =>
    Effect.gen(function*() {
      const props: AlertDialogProps = {
        open: true,
        ...hungarian,
        finalFocus: false
      }
      const play = yield* HtmlPlay.make(AlertDialog, props)
      const dialog = HtmlLocator.role("alertdialog", { name: hungarian.title })
      const testHost = yield* TestHost.TestHost
      const mount = testHost.host.mounts().find((entry) =>
        entry.mount.name === "TrackDialog"
      )
      if (mount === undefined) {
        return yield* Effect.die(
          new Error("AlertDialog: the dialog did not start its mount")
        )
      }

      expect(finalFocusOf(mount.mount.args)).toBe(false)

      play.root.setProps({ open: true, ...hungarian })
      yield* play.expect(dialog).toExist()
      expect(finalFocusOf(mount.mount.args)).toBe(true)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
