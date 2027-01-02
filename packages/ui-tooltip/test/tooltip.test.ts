import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { TestClock } from "effect/testing"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import {
  Tooltip as KitTooltip,
  TooltipEvents as KitTooltipEvents
} from "effect/ui/kit"
import { Locator, TestHost } from "effect/ui/testing"
import { Tooltip, TooltipEvents, TooltipProvider } from "../src/tooltip.ts"

const HarnessMessage = UiSchema.TaggedEnum({
  OpenedTooltip: { triggerId: Schema.NullOr(Schema.String) },
  ClosedTooltip: {}
})

const Harness = Html.component({
  name: "TooltipHarness",
  props: Schema.Struct({
    openOnFocus: Schema.optional(Schema.Boolean),
    disableHoverablePopup: Schema.optional(Schema.Boolean)
  }),
  model: Schema.Struct({
    opens: Schema.Number,
    closes: Schema.Number
  }),
  message: HarnessMessage,
  events: TooltipEvents
}).make({
  init: () => ({ opens: 0, closes: 0 }),
  update: {
    OpenedTooltip: ($, { triggerId }) =>
      $.evolve({ opens: (opens) => opens + 1 }).emit(
        TooltipEvents.Opened({ triggerId })
      ),
    ClosedTooltip: ($) =>
      $.evolve({ closes: (closes) => closes + 1 }).emit(TooltipEvents.Closed())
  },
  view: (h, model) =>
    h.div.children(
      TooltipProvider(h, {
        timeout: 400,
        children: [
          h.div.class("toolbar").children(
            Tooltip(h, {
              props: {
                delay: 500,
                openOnFocus: h.props.openOnFocus ?? true,
                disableHoverablePopup: h.props.disableHoverablePopup ?? false
              },
              onEmit: {
                Opened: ({ triggerId }) =>
                  HarnessMessage.OpenedTooltip({ triggerId }),
                Closed: () => HarnessMessage.ClosedTooltip()
              },
              view: (tooltip) =>
                h.div.class("toolbar-group").children(
                  tooltip
                    .trigger(
                      h.button
                        .attr("id", "bold-trigger")
                        .attr("aria-label", "Bold")
                    )
                    .children("B"),
                  tooltip.positioner(h.div).children(
                    tooltip.popup(h.div).children(
                      tooltip.arrow(h.div),
                      "Make text bold",
                      h.el("kbd").attr("data-slot", "kbd").children("Ctrl+B")
                    )
                  )
                )
            })
          )
        ]
      }),
      h.span
        .attr("role", "status")
        .children(`opened ${String(model.opens)}, closed ${String(model.closes)}`)
    )
})

describe("Tooltip", () => {
  it.effect("opens on focus, describes its trigger and closes on blur", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const trigger = HtmlLocator.role("button", { name: "Bold" })
      const tooltip = Locator.attr("data-slot", "tooltip-content")
      const positioner = Locator.attr("data-slot", "tooltip-positioner")
      const arrow = Locator.attr("data-slot", "tooltip-arrow")
      const status = Locator.attr("role", "status")

      yield* play.expect(trigger).toExist()
      yield* play.expect(tooltip).toExist()
      yield* play.expect(tooltip).toHaveAttribute("role", "tooltip")
      yield* play.expect(tooltip).toHaveAttribute("data-closed")
      yield* play.expect(tooltip).toHaveAttribute("data-open", false)
      yield* play.expect(positioner).toHaveAttribute("data-closed")
      yield* play.expect(arrow).toHaveAttribute("data-closed")
      yield* play.expect(tooltip).toHaveAttribute("data-slot", "tooltip-content")
      yield* play.expect(tooltip).toHaveAttribute("data-side", "top")
      yield* play.expect(tooltip).toHaveAttribute("data-align", "center")
      yield* play.expect(tooltip).toHaveText("Make text boldCtrl+B")
      yield* play.expect(status).toHaveText("opened 0, closed 0")

      const { attrs } = play.root.get(tooltip)
      if (attrs === undefined) {
        return yield* Effect.die(
          new Error("Tooltip: the tooltip popup must be an element")
        )
      }
      const popupId = attrs["id"]
      expect(popupId).toBeDefined()
      if (popupId === undefined) return
      yield* play.expect(trigger).toHaveAttribute("aria-describedby", popupId)
      yield* play.expect(trigger).toHaveAttribute("data-slot", "tooltip-trigger")

      yield* play.focus(trigger)

      yield* play.expect(tooltip).toHaveAttribute("data-open")
      yield* play.expect(tooltip).toHaveAttribute("data-closed", false)
      yield* play.expect(trigger).toHaveAttribute("data-popup-open")
      yield* play.expect(status).toHaveText("opened 1, closed 0")

      yield* play.blur(trigger)

      yield* play.expect(tooltip).toHaveAttribute("data-closed")
      yield* play.expect(tooltip).toHaveAttribute("data-open", false)
      yield* play.expect(status).toHaveText("opened 1, closed 1")

      expect(play.root.emitted).toStrictEqual([
        TooltipEvents.Opened({ triggerId: "bold-trigger" }),
        TooltipEvents.Closed()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("can reserve keyboard focus for the trigger without losing hover or its description", () =>
    Effect.gen(function*() {
      // Outside a browser there is no positioner to report leaving its hover area.
      const play = yield* HtmlPlay.make(Harness, { openOnFocus: false, disableHoverablePopup: true })
      const trigger = HtmlLocator.role("button", { name: "Bold" })
      const tooltip = Locator.attr("data-slot", "tooltip-content")
      yield* play.focus(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-describedby")
      yield* play.expect(tooltip).toHaveAttribute("data-closed")
      expect(play.root.emitted).toStrictEqual([])
      yield* play.fire(trigger, "pointerenter", { pointerType: "mouse" })
      yield* TestClock.adjust("500 millis")
      yield* play.expect(tooltip).toHaveAttribute("data-open")
      expect(play.root.emitted).toStrictEqual([TooltipEvents.Opened({ triggerId: "bold-trigger" })])
      yield* play.fire(trigger, "pointerleave", { pointerType: "mouse" })
      yield* play.expect(tooltip).toHaveAttribute("data-closed")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("waits for its hover delay before opening", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})
      const trigger = HtmlLocator.role("button", { name: "Bold" })
      const tooltip = Locator.attr("data-slot", "tooltip-content")
      const status = Locator.attr("role", "status")

      yield* play.fire(trigger, "pointerenter", { pointerType: "mouse" })
      yield* TestClock.adjust("499 millis")
      yield* play.expect(tooltip).toHaveAttribute("data-closed")
      yield* play.expect(tooltip).toHaveAttribute("data-open", false)
      yield* play.expect(status).toHaveText("opened 0, closed 0")
      expect(play.root.emitted).toStrictEqual([])

      yield* TestClock.adjust("1 milli")
      yield* play.expect(tooltip).toHaveAttribute("data-open")
      yield* play.expect(tooltip).toHaveAttribute("data-closed", false)
      yield* play.expect(status).toHaveText("opened 1, closed 0")
      expect(play.root.emitted).toStrictEqual([
        TooltipEvents.Opened({ triggerId: "bold-trigger" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("closes once when disabled and stays closed when re-enabled", () =>
    Effect.gen(function*() {
      const props = { delay: 0, disabled: false }
      const scene = yield* HtmlScene.make(Tooltip, props, {
        elements: Html.vocabulary,
        view: (tooltip, h) =>
          h.div.children(
            tooltip
              .trigger(
                h.button.attr("id", "bold-trigger").attr("aria-label", "Bold")
              )
              .children("B"),
            tooltip.positioner(h.div).children(
              tooltip.popup(h.div).children(
                tooltip.arrow(h.div),
                "Make text bold"
              )
            )
          )
      })
      const trigger = HtmlLocator.role("button", { name: "Bold" })
      const tooltip = Locator.attr("data-slot", "tooltip-content")
      const positioner = Locator.attr("data-slot", "tooltip-positioner")

      scene
        .expect(tooltip).toHaveAttribute("data-closed")
        .childEmit(
          KitTooltip,
          KitTooltipEvents.RequestedOpen({ triggerId: "bold-trigger" })
        )
        .emitted(TooltipEvents.Opened({ triggerId: "bold-trigger" }))
        .expect(tooltip).toHaveAttribute("data-open")
        .expect(trigger).toHaveAttribute("data-popup-open")
        .props({ ...props, disabled: true })
        .emitted(TooltipEvents.Closed())
        .expect(tooltip).toHaveAttribute("data-closed")
        .expect(tooltip).toHaveAttribute("data-open", false)
        .expect(positioner).toHaveAttribute("data-closed")
        .expect(trigger).toHaveAttribute("data-popup-open", false)
        .props({ ...props, disabled: false })
        .expect(tooltip).toHaveAttribute("data-closed")
        .expect(tooltip).toHaveAttribute("data-open", false)
        .expect(trigger).toHaveAttribute("data-popup-open", false)
        .props({ ...props, disabled: true })
        .expect(tooltip).toHaveAttribute("data-closed")
        .props({ ...props, disabled: false })
        .expect(tooltip).toHaveAttribute("data-closed")

      expect(scene.current.emitted).toStrictEqual([])
      expect(scene.current.pending).toStrictEqual([])
    }))
})
