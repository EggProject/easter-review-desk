import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { MenuChangeReason } from "effect/ui/kit"
import type { MenuItem } from "effect/ui/kit"
import { Locator, TestHost } from "effect/ui/testing"
import {
  ContextMenu,
  ContextMenuEvents
} from "../src/context-menu.ts"

const words = {
  hu: {
    more: "Továbbiak",
    change: "Módosítás",
    accept: "Elfogadás"
  },
  en: {
    more: "More",
    change: "Change",
    accept: "Accept"
  }
} as const

const HarnessMessage = UiSchema.TaggedEnum({
  RequestedOpenMenu: {
    reason: MenuChangeReason,
    triggerId: Schema.NullOr(Schema.String)
  },
  RequestedCloseMenu: { reason: MenuChangeReason },
  PickedItem: { value: Schema.String }
})

const Harness = Html.component({
  name: "ContextMenuHarness",
  props: Schema.Struct({
    language: Schema.Literals(["hu", "en"])
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    selection: Schema.String
  }),
  message: HarnessMessage,
  events: ContextMenuEvents
}).make({
  init: () => ({ open: false, selection: "" }),
  update: {
    RequestedOpenMenu: ($, { reason, triggerId }) =>
      $.evolve({ open: true }).emit(
        ContextMenuEvents.RequestedOpen({ reason, triggerId })
      ),
    RequestedCloseMenu: ($, { reason }) =>
      $.evolve({ open: false }).emit(
        ContextMenuEvents.RequestedClose({ reason })
      ),
    PickedItem: ($, { value }) =>
      $.evolve({ selection: value }).emit(
        ContextMenuEvents.Picked({ value })
      )
  },
  view: (h, model) => {
    const labels = words[h.props.language]
    const items: ReadonlyArray<MenuItem> = [
      { value: "change", label: labels.change },
      { value: "accept", label: labels.accept, disabled: true }
    ]
    return h.div.class("context-menu-harness").children(
      ContextMenu(h, {
        props: { open: model.open, items },
        onEmit: {
          RequestedOpen: ({ reason, triggerId }) =>
            HarnessMessage.RequestedOpenMenu({ reason, triggerId }),
          RequestedClose: ({ reason }) =>
            HarnessMessage.RequestedCloseMenu({ reason }),
          Picked: ({ value }) => HarnessMessage.PickedItem({ value }),
          Highlighted: () => undefined,
          Settled: () => undefined
        },
        view: (menu) =>
          h.div.class("context-menu-area").children(
            menu.trigger(h.div.class("context-menu-row")).children(
              labels.more
            ),
            menu.portal(h.div).children(
              menu.content(h.div).children(
                menu
                  .item({ element: h.div, value: "change" })
                  .children(labels.change),
                menu
                  .item({ element: h.div, value: "accept" })
                  .children(labels.accept)
              )
            )
          )
      }),
      h.p
        .attr("role", "status")
        .attr("data-role", "selection")
        .children(
          model.selection === "change"
            ? labels.change
            : model.selection === "accept"
            ? labels.accept
            : ""
        )
    )
  }
})

describe("ContextMenu", () => {
  it.effect("renders the trigger, portal and original content defaults in a scene", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, { language: "hu" })
      const labels = words.hu
      const trigger = Locator.attr("data-slot", "context-menu-trigger")
      const portal = Locator.attr("data-slot", "context-menu-portal")
      const content = Locator.attr("data-slot", "context-menu-content")

      scene
        .expect(trigger)
        .toHaveAttributes({
          "data-slot": "context-menu-trigger",
          tabindex: "0"
        })
        .expect(trigger)
        .toHaveAttribute("class", /review-desk-context-menu-trigger/)
        .expect(trigger)
        .toHaveText(labels.more)
        .expect(portal)
        .toHaveAttributes({
          class: "review-desk-context-menu-portal",
          "data-slot": "context-menu-portal"
        })
        .expect(content)
        .toHaveAttributes({
          class: "review-desk-context-menu-content",
          "data-slot": "context-menu-content",
          "data-side": "right",
          "data-align": "start"
        })
    }))

  it.effect("opens on a right click, keeps disabled items inert and picks with a click", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { language: "hu" })
      const labels = words.hu
      const trigger = Locator.attr("data-slot", "context-menu-trigger")
      const content = Locator.attr("data-slot", "context-menu-content")
      const change = Locator.attr("data-menu-item", "change")
      const accept = Locator.attr("data-menu-item", "accept")
      const status = Locator.attr("data-role", "selection")

      yield* play.fire(trigger, "contextmenu", {
        x: 10,
        y: 20,
        pointerType: "mouse"
      })
      yield* play.expect(trigger).toHaveAttribute("data-popup-open")
      yield* play.expect(content).toHaveAttribute("data-open")
      yield* play.expect(content).toHaveAttributes({
        class: "review-desk-context-menu-content",
        "data-slot": "context-menu-content",
        "data-side": "right",
        "data-align": "start"
      })

      const enabled = HtmlLocator.role("menuitem", { name: labels.change })
      const disabled = HtmlLocator.role("menuitem", { name: labels.accept })
      yield* play.expect(enabled).toHaveAttributes({
        class: "review-desk-context-menu-item",
        "data-slot": "context-menu-item",
        "data-variant": "default",
        "data-inset": false,
        "aria-disabled": false,
        "data-disabled": false
      })
      yield* play.expect(disabled).toHaveAttributes({
        class: "review-desk-context-menu-item",
        "data-slot": "context-menu-item",
        "data-variant": "default",
        "aria-disabled": "true"
      })
      yield* play.expect(disabled).toHaveAttribute("data-disabled")
      yield* play.expect(change).toExist()
      yield* play.expect(accept).toExist()

      yield* play.keydown(accept, "Enter")
      yield* play.expect(status).toHaveText("")
      yield* play.expect(content).toHaveAttribute("data-open")
      expect(play.root.emitted).toStrictEqual([
        ContextMenuEvents.RequestedOpen({
          reason: "trigger-press",
          triggerId: null
        })
      ])

      yield* play.click(change)
      yield* play.expect(status).toHaveText(labels.change)
      yield* play.expect(trigger).toHaveAttribute("data-popup-open", false)
      yield* play.expect(content).toHaveAttribute("data-open", false)
      expect(play.root.emitted).toStrictEqual([
        ContextMenuEvents.RequestedOpen({
          reason: "trigger-press",
          triggerId: null
        }),
        ContextMenuEvents.Picked({ value: "change" }),
        ContextMenuEvents.RequestedClose({ reason: "item-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("opens from the keyboard, highlights the first enabled item and picks with Enter", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { language: "en" })
      const labels = words.en
      const trigger = Locator.attr("data-slot", "context-menu-trigger")
      const content = Locator.attr("data-slot", "context-menu-content")
      const change = Locator.attr("data-menu-item", "change")
      const status = Locator.attr("data-role", "selection")

      yield* play.focus(trigger)
      yield* play.keydown(trigger, "ContextMenu")
      yield* play.expect(trigger).toHaveAttribute("data-popup-open")
      yield* play.expect(content).toHaveAttribute("data-open")
      yield* play.expect(change).toHaveAttribute("data-highlighted")

      yield* play.focus(change)
      yield* play.press("Enter")
      yield* play.expect(status).toHaveText(labels.change)
      yield* play.expect(trigger).toHaveAttribute("data-popup-open", false)
      expect(play.root.emitted).toStrictEqual([
        ContextMenuEvents.RequestedOpen({
          reason: "trigger-press",
          triggerId: null
        }),
        ContextMenuEvents.Picked({ value: "change" }),
        ContextMenuEvents.RequestedClose({ reason: "item-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("closes on Escape and reports the escape-key reason", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { language: "hu" })
      const trigger = Locator.attr("data-slot", "context-menu-trigger")
      const content = Locator.attr("data-slot", "context-menu-content")
      const change = Locator.attr("data-menu-item", "change")
      const status = Locator.attr("data-role", "selection")

      yield* play.fire(trigger, "contextmenu", {
        x: 10,
        y: 20,
        pointerType: "mouse"
      })
      yield* play.expect(content).toHaveAttribute("data-open")
      yield* play.focus(change)
      yield* play.press("Escape")
      yield* play.expect(trigger).toHaveAttribute("data-popup-open", false)
      yield* play.expect(content).toHaveAttribute("data-open", false)
      yield* play.expect(status).toHaveText("")
      expect(play.root.emitted).toStrictEqual([
        ContextMenuEvents.RequestedOpen({
          reason: "trigger-press",
          triggerId: null
        }),
        ContextMenuEvents.RequestedClose({ reason: "escape-key" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
