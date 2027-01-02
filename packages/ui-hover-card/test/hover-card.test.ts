import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { TestClock } from "effect/testing"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import {
  PreviewCardDismissReason,
  PreviewCardOpenReason
} from "effect/ui/kit"
import { Locator, TestHost } from "effect/ui/testing"
import { HoverCard, HoverCardEvents } from "../src/hover-card.ts"

const HoverCardMessage = UiSchema.TaggedEnum({
  RequestedOpenPreview: {
    triggerId: Schema.NullOr(Schema.String),
    reason: PreviewCardOpenReason
  },
  RequestedClosePreview: { reason: PreviewCardDismissReason },
  SettledPreview: { open: Schema.Boolean },
  DismissedPreview: {}
})

const HoverCardHarness = Html.component({
  name: "HoverCardHarness",
  props: Schema.Struct({}),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: HoverCardMessage,
  events: HoverCardEvents
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpenPreview: ($, { reason, triggerId }) =>
      $.evolve({ open: true }).emit(
        HoverCardEvents.RequestedOpen({ triggerId, reason })
      ),
    RequestedClosePreview: ($, { reason }) =>
      $.evolve({ open: false }).emit(HoverCardEvents.RequestedClose({ reason })),
    SettledPreview: ($, { open }) => $.emit(HoverCardEvents.Settled({ open })),
    DismissedPreview: ($) => $.evolve({ open: false })
  },
  view: (h, model) =>
    h.div.class("hover-card-harness").children(
      HoverCard(h, {
        props: { open: model.open },
        onEmit: {
          RequestedOpen: ({ reason, triggerId }) =>
            HoverCardMessage.RequestedOpenPreview({ triggerId, reason }),
          RequestedClose: ({ reason }) =>
            HoverCardMessage.RequestedClosePreview({ reason }),
          Settled: ({ open }) => HoverCardMessage.SettledPreview({ open })
        },
        view: (hoverCard) =>
          h.div.class("hover-card-anchor").children(
            hoverCard
              .trigger({
                element: h.a.attr("id", "typography-link").attr("href", "/typography")
              })
              .children("Tipográfia"),
            hoverCard.portal(h.div)?.children(
              hoverCard.positioner(h.div).children(
                hoverCard.popup(h.div).children(
                  h.p("A betűk elrendezésének művészete."),
                  h.button
                    .on("click", HoverCardMessage.DismissedPreview())
                    .children("Bezárás")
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
  if (!("position" in args)) return undefined
  const position = args.position
  if (
    typeof position !== "object" || position === null ||
    !("options" in position)
  ) {
    return undefined
  }
  const options = position.options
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

describe("HoverCard", () => {
  it.effect("opens on hover after its delay, cancels a leave before the delay and closes after its content action", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(HoverCardHarness, {})
      const testHost = yield* TestHost.TestHost
      const trigger = HtmlLocator.role("link", { name: "Tipográfia" })
      const card = Locator.attr("data-slot", "hover-card-content")
      const close = HtmlLocator.role("button", { name: "Bezárás" })

      yield* play.expect(trigger).toHaveAttributes({
        href: "/typography",
        "data-slot": "hover-card-trigger",
        class: "review-desk-hover-card-trigger",
        "data-popup-open": false
      })
      yield* play.expect(card).toBeAbsent()

      yield* play.fire(trigger, "pointerenter", {
        pointerType: "mouse",
        x: 10,
        y: 10
      })
      yield* TestClock.adjust("300 millis")
      yield* play.fire(trigger, "pointerleave", {
        pointerType: "mouse",
        x: 0,
        y: 0
      })
      yield* TestClock.adjust("1 second")
      yield* play.expect(card).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.fire(trigger, "pointerenter", {
        pointerType: "mouse",
        x: 10,
        y: 10
      })
      yield* TestClock.adjust("599 millis")
      yield* play.expect(card).toBeAbsent()
      yield* TestClock.adjust("1 milli")
      yield* play.expect(card).toExist()
      yield* play.expect(card).toHaveAttributes({
        "data-slot": "hover-card-content",
        "data-side": "bottom",
        "data-align": "center",
        class: "review-desk-hover-card-content"
      })
      yield* play.expect(card).toHaveText(
        "A betűk elrendezésének művészete.Bezárás"
      )
      yield* play.expect(trigger).toHaveAttribute("data-popup-open")
      yield* play.expect(Locator.attr("data-slot", "hover-card-portal"))
        .toExist()
      yield* play.expect(
        Locator.className("review-desk-hover-card-positioner")
      ).toExist()

      expect(positionOptionsOfMount(testHost, "TrackPreviewCard"))
        .toStrictEqual([
          {
            side: "bottom",
            align: "center",
            sideOffset: 4,
            alignOffset: 4
          }
        ])

      yield* play.click(close)
      yield* play.expect(card).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("data-popup-open", false)
      expect(play.root.emitted).toStrictEqual([
        HoverCardEvents.RequestedOpen({
          triggerId: "typography-link",
          reason: "trigger-hover"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("opens on keyboard focus after its delay and stays closed when focus leaves early", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(HoverCardHarness, {})
      const trigger = HtmlLocator.role("link", { name: "Tipográfia" })
      const card = Locator.attr("data-slot", "hover-card-content")
      const close = HtmlLocator.role("button", { name: "Bezárás" })

      yield* play.focus(trigger)
      yield* play.expect(trigger).toBeFocused()
      yield* TestClock.adjust("599 millis")
      yield* play.expect(card).toBeAbsent()
      yield* play.blur(trigger)
      yield* TestClock.adjust("1 second")
      yield* play.expect(card).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.focus(trigger)
      yield* TestClock.adjust("600 millis")
      yield* play.expect(card).toExist()
      yield* play.expect(card).toHaveAttribute(
        "data-slot",
        "hover-card-content"
      )
      expect(play.root.emitted).toStrictEqual([
        HoverCardEvents.RequestedOpen({
          triggerId: "typography-link",
          reason: "trigger-focus"
        })
      ])

      yield* play.click(close)
      yield* play.expect(card).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("data-popup-open", false)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
