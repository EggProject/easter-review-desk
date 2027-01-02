import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Popover, PopoverEvents, PopoverHeader } from "../src/popover.ts"

const PopoverHarness = Html.component({
  name: "PopoverHarness",
  props: Schema.Struct({}),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PopoverEvents,
  events: PopoverEvents
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($, { reason, triggerId }) =>
      $.evolve({ open: true }).emit(
        PopoverEvents.RequestedOpen({ triggerId, reason })
      ),
    RequestedClose: ($, { reason }) =>
      $.evolve({ open: false }).emit(PopoverEvents.RequestedClose({ reason })),
    Settled: ($, { open }) => $.emit(PopoverEvents.Settled({ open }))
  },
  view: (h, model) =>
    h.div.class("popover-harness").children(
      Popover(h, {
        props: { open: model.open },
        onEmit: (event) => event,
        view: (popover) =>
          h.div.class("popover-anchor").children(
            popover
              .trigger({
                element: h.button.attr("id", "open-notifications")
              })
              .children("Értesítések"),
            popover.portal(h.div)?.children(
              popover.positioner(h.div).children(
                popover.popup(h.div).children(
                  PopoverHeader(h).children(
                    popover.title(h.h2).children("Értesítések"),
                    popover
                      .description(h.p)
                      .children("Minden olvasatlan értesítés.")
                  ),
                  h.p("Nincs új értesítés."),
                  popover.close(h.button).children("Bezárás")
                )
              )
            )
          )
      })
    )
})

interface TrackedPositionOptions {
  readonly side: unknown
  readonly align: unknown
  readonly sideOffset: unknown
  readonly alignOffset: unknown
}

const positionOptionsOf = (
  args: unknown
): TrackedPositionOptions | undefined => {
  if (typeof args !== "object" || args === null) return undefined
  const holder = "position" in args ? args.position : args
  if (
    typeof holder !== "object" || holder === null || !("options" in holder)
  ) {
    return undefined
  }
  const options = holder.options
  if (typeof options !== "object" || options === null) return undefined
  return {
    side: "side" in options ? options.side : undefined,
    align: "align" in options ? options.align : undefined,
    sideOffset: "sideOffset" in options ? options.sideOffset : undefined,
    alignOffset: "alignOffset" in options ? options.alignOffset : undefined
  }
}

interface RecordedTestHost {
  readonly host: {
    readonly mounts: () => ReadonlyArray<{
      readonly mount: { readonly name: string; readonly args: unknown }
    }>
  }
}

const positionOptionsOfMount = (
  testHost: RecordedTestHost,
  name: string
): ReadonlyArray<TrackedPositionOptions> => {
  const collected: Array<TrackedPositionOptions> = []
  for (const entry of testHost.host.mounts()) {
    if (entry.mount.name !== name) continue
    const options = positionOptionsOf(entry.mount.args)
    if (options !== undefined) collected.push(options)
  }
  return collected
}

describe("Popover", () => {
  it.effect("opens its titled and described content from the trigger and closes from its close button", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(PopoverHarness, {})
      const testHost = yield* TestHost.TestHost
      const trigger = HtmlLocator.role("button", { name: "Értesítések" })
      const dialog = HtmlLocator.role("dialog", { name: "Értesítések" })
      const header = Locator.attr("data-slot", "popover-header")
      const title = Locator.attr("data-slot", "popover-title")
      const description = Locator.attr("data-slot", "popover-description")
      const close = HtmlLocator.role("button", { name: "Bezárás" })

      yield* play.expect(trigger).toHaveAttributes({
        type: "button",
        "aria-haspopup": "dialog",
        "aria-expanded": "false",
        "data-slot": "popover-trigger",
        class: "review-desk-popover-trigger"
      })
      yield* play.expect(dialog).toBeAbsent()

      yield* play.focus(trigger)
      yield* play.expect(trigger).toBeFocused()

      yield* play.click(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(dialog).toHaveAttributes({
        role: "dialog",
        "data-slot": "popover-content",
        "data-side": "bottom",
        "data-align": "center",
        class: "review-desk-popover-content"
      })
      yield* play.expect(dialog).toHaveAttribute("data-open")
      yield* play.expect(Locator.className("review-desk-popover-positioner"))
        .toExist()
      yield* play.expect(header).toHaveAttributes({
        "data-slot": "popover-header",
        class: "review-desk-popover-header"
      })
      yield* play.expect(header).toHaveText(
        "ÉrtesítésekMinden olvasatlan értesítés."
      )
      yield* play.expect(title).toHaveAttributes({
        "data-slot": "popover-title",
        class: "review-desk-popover-title"
      })
      yield* play.expect(title).toHaveText("Értesítések")
      yield* play.expect(description).toHaveAttributes({
        "data-slot": "popover-description",
        class: "review-desk-popover-description"
      })
      yield* play.expect(description).toHaveText(
        "Minden olvasatlan értesítés."
      )
      yield* play.expect(dialog).toHaveText(
        "ÉrtesítésekMinden olvasatlan értesítés.Nincs új értesítés.Bezárás"
      )
      yield* play.expect(close).toHaveAttribute("type", "button")

      expect(positionOptionsOfMount(testHost, "TrackPosition")).toStrictEqual([
        {
          side: "bottom",
          align: "center",
          sideOffset: 4,
          alignOffset: 0
        }
      ])

      const dialogAttrs = play.root.get(dialog).attrs
      if (dialogAttrs === undefined) {
        return yield* Effect.die(new Error("Popover: the dialog popup must be an element"))
      }
      const labelledBy = dialogAttrs["aria-labelledby"]
      const describedBy = dialogAttrs["aria-describedby"]
      const popupId = dialogAttrs["id"]
      expect(labelledBy).toBeDefined()
      expect(describedBy).toBeDefined()
      expect(popupId).toBeDefined()
      if (
        labelledBy === undefined || describedBy === undefined ||
        popupId === undefined
      ) return
      expect(labelledBy).toBe(play.root.get(title).attrs?.["id"])
      expect(describedBy).toBe(play.root.get(description).attrs?.["id"])
      yield* play.expect(Locator.attr("id", labelledBy)).toHaveText(
        "Értesítések"
      )
      yield* play.expect(Locator.attr("id", describedBy)).toHaveText(
        "Minden olvasatlan értesítés."
      )
      yield* play.expect(trigger).toHaveAttribute("aria-controls", popupId)

      yield* play.focus(close)
      yield* play.expect(close).toBeFocused()
      yield* play.click(close)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(trigger).toHaveAttribute("aria-controls", false)

      expect(play.root.emitted).toStrictEqual([
        PopoverEvents.RequestedOpen({
          triggerId: "open-notifications",
          reason: "trigger-press"
        }),
        PopoverEvents.RequestedClose({ reason: "close-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
