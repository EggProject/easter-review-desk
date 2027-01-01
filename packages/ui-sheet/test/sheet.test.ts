import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { DialogDismissReason } from "effect/ui/kit"
import { Locator, TestHost } from "effect/ui/testing"
import { Sheet, SheetEvents, SheetFooter, SheetHeader } from "../src/sheet.ts"

const HarnessMessage = UiSchema.TaggedEnum({
  RequestedOpenSheet: { triggerId: Schema.NullOr(Schema.String) },
  RequestedCloseSheet: { reason: DialogDismissReason },
  SettledSheet: { open: Schema.Boolean },
  ClickedApply: {}
})

const Harness = Html.component({
  name: "SheetHarness",
  model: Schema.Struct({
    open: Schema.Boolean,
    status: Schema.String
  }),
  message: HarnessMessage,
  events: SheetEvents
}).make({
  init: () => ({ open: false, status: "Ready" }),
  update: {
    RequestedOpenSheet: ($, { triggerId }) =>
      $.evolve({ open: true }).emit(SheetEvents.RequestedOpen({ triggerId })),
    RequestedCloseSheet: ($, { reason }) =>
      $.evolve({ open: false }).emit(SheetEvents.RequestedClose({ reason })),
    SettledSheet: ($, { open }) => $.emit(SheetEvents.Settled({ open })),
    ClickedApply: ($) => $.evolve({ status: "Applied" })
  },
  view: (h, model) =>
    Sheet(h, {
      props: { open: model.open, side: "left" },
      onEmit: {
        RequestedOpen: ({ triggerId }) =>
          HarnessMessage.RequestedOpenSheet({ triggerId }),
        RequestedClose: ({ reason }) =>
          HarnessMessage.RequestedCloseSheet({ reason }),
        Settled: ({ open }) => HarnessMessage.SettledSheet({ open })
      },
      view: (sheet) =>
        h.div.class("sheet-harness").children(
          sheet.trigger(h.button.attr("id", "open-filters")).children(
            "Open filters"
          ),
          h.span.attr("role", "status").children(model.status),
          sheet.portal(h.div)?.children(
            sheet.backdrop(h.div),
            sheet.popup(h.div).children(
              SheetHeader(h).children(
                sheet.title(h.h2).children("Edit filters"),
                sheet.description(h.p).children("Choose which items show.")
              ),
              sheet.close(h.button.class("review-desk-sheet-close"))
                .attr("aria-label", "Close panel").children("×"),
              h.p("Filter list"),
              h.button.on("click", HarnessMessage.ClickedApply()).children(
                "Apply filter"
              ),
              SheetFooter(h).children(
                sheet.close(h.button).children("Close filters")
              )
            )
          )
        )
    })
})

describe("Sheet", () => {
  it.effect("opens from its trigger and closes from its close button", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const trigger = HtmlLocator.role("button", { name: "Open filters" })
      const dialog = HtmlLocator.role("dialog", { name: "Edit filters" })
      const close = HtmlLocator.role("button", { name: "Close filters" })

      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toExist()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(trigger).toHaveAttribute("aria-haspopup", "dialog")
      yield* play.expect(trigger).toHaveAttribute("data-slot", "sheet-trigger")

      yield* play.click(trigger)

      yield* play.expect(dialog).toExist()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(
        HtmlLocator.role("heading", { name: "Edit filters", level: 2 })
      ).toExist()
      yield* play.expect(dialog).toHaveAttribute("data-slot", "sheet-content")
      yield* play.expect(dialog).toHaveAttribute("data-side", "left")
      yield* play.expect(Locator.attr("data-slot", "sheet-overlay")).toExist()
      yield* play.expect(Locator.attr("data-slot", "sheet-portal")).toExist()
      yield* play.expect(Locator.attr("data-slot", "sheet-header")).toHaveText(
        "Edit filtersChoose which items show."
      )
      yield* play.expect(Locator.attr("data-slot", "sheet-title")).toExist()
      yield* play.expect(
        Locator.attr("data-slot", "sheet-description")
      ).toExist()
      yield* play.expect(Locator.attr("data-slot", "sheet-footer")).toHaveText(
        "Close filters"
      )
      yield* play.expect(close).toHaveAttribute("data-slot", "sheet-close")

      const { attrs } = play.root.get(dialog)
      if (attrs === undefined) {
        return yield* Effect.die(
          new Error("Sheet: the dialog popup must be an element")
        )
      }
      const labelledBy = attrs["aria-labelledby"]
      const describedBy = attrs["aria-describedby"]
      expect(labelledBy).toBeDefined()
      expect(describedBy).toBeDefined()
      if (labelledBy === undefined || describedBy === undefined) return
      yield* play.expect(Locator.attr("id", labelledBy)).toHaveText(
        "Edit filters"
      )
      yield* play.expect(Locator.attr("id", describedBy)).toHaveText(
        "Choose which items show."
      )

      yield* play.click(close)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toExist()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")

      expect(play.root.emitted).toStrictEqual([
        SheetEvents.RequestedOpen({ triggerId: "open-filters" }),
        SheetEvents.RequestedClose({ reason: "close-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps custom content interactive and closes on an outside press", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const trigger = HtmlLocator.role("button", { name: "Open filters" })
      const dialog = HtmlLocator.role("dialog", { name: "Edit filters" })
      const apply = HtmlLocator.role("button", { name: "Apply filter" })
      const status = Locator.attr("role", "status")

      yield* play.click(trigger)
      yield* play.expect(dialog).toExist()
      yield* play.expect(status).toHaveText("Ready")

      yield* play.click(apply)
      yield* play.expect(status).toHaveText("Applied")
      yield* play.expect(dialog).toExist()

      yield* play.click(Locator.attr("data-slot", "sheet-overlay"))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toExist()

      expect(play.root.emitted).toStrictEqual([
        SheetEvents.RequestedOpen({ triggerId: "open-filters" }),
        SheetEvents.RequestedClose({ reason: "outside-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the corner close and the footer close usable together", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const trigger = HtmlLocator.role("button", { name: "Open filters" })
      const dialog = HtmlLocator.role("dialog", { name: "Edit filters" })
      const cornerClose = HtmlLocator.role("button", { name: "Close panel" })
      const footerClose = HtmlLocator.role("button", {
        name: "Close filters"
      })

      yield* play.expect(dialog).toBeAbsent()
      yield* play.click(trigger)
      yield* play.expect(dialog).toExist()
      yield* play.expect(cornerClose).toExist()
      yield* play.expect(footerClose).toExist()
      yield* play.expect(cornerClose).toHaveAttributes({
        type: "button",
        "data-slot": "sheet-close",
        class: "review-desk-sheet-close",
        "aria-label": "Close panel"
      })
      yield* play.expect(footerClose).toHaveAttributes({
        type: "button",
        "data-slot": "sheet-close",
        class: false
      })

      yield* play.click(cornerClose)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")

      yield* play.click(trigger)
      yield* play.expect(dialog).toExist()
      yield* play.click(footerClose)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")

      expect(play.root.emitted).toStrictEqual([
        SheetEvents.RequestedOpen({ triggerId: "open-filters" }),
        SheetEvents.RequestedClose({ reason: "close-press" }),
        SheetEvents.RequestedOpen({ triggerId: "open-filters" }),
        SheetEvents.RequestedClose({ reason: "close-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
