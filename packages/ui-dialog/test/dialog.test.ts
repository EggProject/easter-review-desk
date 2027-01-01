import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { DeskDialog } from "@easter-review-desk/ui-dialog/dialog"

const hungarian = {
  trigger: "Piszkozatok törlése",
  title: "Biztosan törlöd a piszkozatokat?",
  description: "A törlés nem vonható vissza.",
  cancel: "Mégse",
  confirm: "Törlés"
}

const english = {
  trigger: "Delete drafts",
  title: "Delete the drafts?",
  description: "This action cannot be undone.",
  cancel: "Cancel",
  confirm: "Delete"
}

describe("DeskDialog", () => {
  it.effect("opens from its trigger and closes with both translated buttons", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(DeskDialog, hungarian)
      const trigger = HtmlLocator.role("button", { name: hungarian.trigger })
      const dialog = HtmlLocator.role("dialog", { name: hungarian.title })
      const cancel = HtmlLocator.role("button", { name: hungarian.cancel })
      const confirm = HtmlLocator.role("button", { name: hungarian.confirm })

      yield* play.expect(trigger).toExist()
      yield* play.expect(dialog).toBeAbsent()

      yield* play.click(trigger)
      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveText(
        [hungarian.title, hungarian.description, hungarian.cancel, hungarian.confirm].join("")
      )
      yield* play.expect(HtmlLocator.role("heading", { name: hungarian.title, level: 2 })).toExist()
      yield* play.expect(cancel).toHaveAttribute("type", "button")
      yield* play.expect(cancel).toHaveAttribute("autofocus")
      yield* play.expect(confirm).toHaveAttribute("type", "button")
      yield* play.expect(confirm).toHaveAttribute("autofocus", false)

      const { attrs } = play.root.get(dialog)
      if (attrs === undefined) {
        return yield* Effect.die(new Error("DeskDialog: the dialog popup must be an element"))
      }
      const labelledBy = attrs["aria-labelledby"]
      const describedBy = attrs["aria-describedby"]
      expect(labelledBy).toBeDefined()
      expect(describedBy).toBeDefined()
      if (labelledBy === undefined || describedBy === undefined) return
      yield* play.expect(Locator.attr("id", labelledBy)).toHaveText(hungarian.title)
      yield* play.expect(Locator.attr("id", describedBy)).toHaveText(hungarian.description)

      yield* play.click(cancel)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toExist()

      yield* play.click(trigger)
      yield* play.expect(dialog).toExist()
      yield* play.click(confirm)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toExist()

      yield* play.click(trigger)
      yield* play.expect(dialog).toExist()
      yield* play.click(Locator.attr("data-dialog-backdrop"))
      yield* play.expect(dialog).toBeAbsent()

      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the open dialog and updates its labels when the language changes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(DeskDialog, hungarian)
      yield* play.click(HtmlLocator.role("button", { name: hungarian.trigger }))
      yield* play.expect(HtmlLocator.role("dialog", { name: hungarian.title })).toExist()

      play.root.setProps(english)

      yield* play.expect(HtmlLocator.role("dialog", { name: english.title })).toExist()
      yield* play.expect(HtmlLocator.role("dialog", { name: hungarian.title })).toBeAbsent()
      yield* play.expect(HtmlLocator.role("heading", { name: english.title, level: 2 })).toExist()
      yield* play.expect(Locator.text(english.description)).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: english.trigger })).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: english.cancel })).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: english.confirm })).toExist()

      yield* play.click(HtmlLocator.role("button", { name: english.confirm }))
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent()
      yield* play.expect(HtmlLocator.role("button", { name: english.trigger })).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
