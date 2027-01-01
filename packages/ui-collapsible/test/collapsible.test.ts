import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { CollapsibleToggleReason } from "effect/ui/kit"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleEvents,
  CollapsibleTrigger
} from "../src/collapsible.ts"

const HarnessProps = Schema.Struct({
  initialOpen: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean),
  keepMounted: Schema.optional(Schema.Boolean)
})

const HarnessMessage = UiSchema.TaggedEnum({
  ToggledCollapsible: {
    open: Schema.Boolean,
    reason: CollapsibleToggleReason
  },
  SettledCollapsible: { open: Schema.Boolean }
})

const Harness = Html.component({
  name: "CollapsibleHarness",
  props: HarnessProps,
  model: Schema.Struct({ open: Schema.Boolean }),
  message: HarnessMessage,
  events: CollapsibleEvents
}).make({
  init: ($) => ({ open: $.props.initialOpen ?? false }),
  update: {
    ToggledCollapsible: ($, { open, reason }) =>
      $.evolve({ open }).emit(CollapsibleEvents.Toggled({ open, reason })),
    SettledCollapsible: ($, { open }) =>
      $.emit(CollapsibleEvents.Settled({ open }))
  },
  view: (h, model) =>
    h.div(
      Collapsible(h, {
        props: {
          open: model.open,
          disabled: h.props.disabled,
          keepMounted: h.props.keepMounted
        },
        onEmit: {
          Toggled: ({ open, reason }) =>
            HarnessMessage.ToggledCollapsible({ open, reason }),
          Settled: ({ open }) => HarnessMessage.SettledCollapsible({ open })
        },
        view: (collapsible) =>
          collapsible.root(h.div).children(
            collapsible
              .trigger(
                CollapsibleTrigger(h).attr("data-trigger-extra", "yes")
              )
              .children("More keys"),
            collapsible
              .panel(
                CollapsibleContent(h).attr("data-content-extra", "yes")
              )
              ?.children(h.p("Only visible when open"))
          )
      }),
      h.span.attr("role", "status").children(
        model.open ? "open" : "closed"
      )
    )
})

const triggerLocator = HtmlLocator.role("button", { name: "More keys" })
const rootLocator = Locator.attr("data-slot", "collapsible")
const contentLocator = Locator.attr("data-slot", "collapsible-content")
const statusLocator = Locator.attr("role", "status")

describe("Collapsible", () => {
  it.effect("toggles its panel from the trigger and reports the parent value", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {})

      yield* play.expect(triggerLocator).toHaveAttributes({
        class: "review-desk-collapsible-trigger",
        type: "button",
        "data-slot": "collapsible-trigger",
        "data-trigger-extra": "yes",
        "aria-expanded": "false"
      })
      yield* play.expect(rootLocator).toHaveAttributes({
        class: "review-desk-collapsible",
        "data-slot": "collapsible"
      })
      yield* play.expect(Locator.inside(rootLocator, triggerLocator)).toExist()
      yield* play.expect(contentLocator).toBeAbsent()
      yield* play.expect(statusLocator).toHaveText("closed")

      yield* play.focus(triggerLocator)
      yield* play.expect(triggerLocator).toBeFocused()
      yield* play.click(triggerLocator)

      yield* play.expect(triggerLocator).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      yield* play.expect(contentLocator).toHaveAttributes({
        class: "review-desk-collapsible-content",
        "data-slot": "collapsible-content",
        "data-content-extra": "yes"
      })
      yield* play.expect(contentLocator).toHaveText(
        "Only visible when open"
      )
      yield* play.expect(statusLocator).toHaveText("open")

      const { attrs } = play.root.get(triggerLocator)
      if (attrs === undefined) {
        return yield* Effect.die(
          new Error("Collapsible: the trigger must be an element")
        )
      }
      const controls = attrs["aria-controls"]
      expect(controls).toBeDefined()
      if (controls !== undefined) {
        yield* play.expect(Locator.attr("id", controls)).toHaveText(
          "Only visible when open"
        )
      }

      yield* play.click(triggerLocator)
      yield* play.expect(triggerLocator).toHaveAttribute(
        "aria-expanded",
        "false"
      )
      yield* play.expect(contentLocator).toBeAbsent()
      yield* play.expect(statusLocator).toHaveText("closed")

      expect(play.root.emitted).toStrictEqual([
        CollapsibleEvents.Toggled({ open: true, reason: "trigger-press" }),
        CollapsibleEvents.Toggled({ open: false, reason: "trigger-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders an initially open panel with its parent content", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { initialOpen: true })

      yield* play.expect(triggerLocator).toHaveAttribute(
        "aria-expanded",
        "true"
      )
      yield* play.expect(rootLocator).toHaveAttribute("data-open")
      yield* play.expect(contentLocator).toHaveAttribute("data-open")
      yield* play.expect(contentLocator).toHaveText("Only visible when open")
      yield* play.expect(statusLocator).toHaveText("open")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps a mounted closed panel hidden", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { keepMounted: true })

      yield* play.expect(contentLocator).toExist()
      yield* play.expect(contentLocator).toHaveAttribute("hidden")
      yield* play.expect(contentLocator).toHaveAttribute("data-closed")
      yield* play.expect(contentLocator).toHaveText("Only visible when open")
      yield* play.expect(statusLocator).toHaveText("closed")

      yield* play.click(triggerLocator)

      yield* play.expect(contentLocator).toHaveAttribute("hidden", false)
      yield* play.expect(contentLocator).toHaveAttribute("data-open")
      yield* play.expect(statusLocator).toHaveText("open")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the disabled state on its trigger and root", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { disabled: true })

      yield* play.expect(triggerLocator).toBeDisabled()
      yield* play.expect(triggerLocator).toHaveAttributes({
        class: "review-desk-collapsible-trigger",
        "data-slot": "collapsible-trigger",
        "data-disabled": "",
        "aria-expanded": "false"
      })
      yield* play.expect(rootLocator).toHaveAttribute("data-disabled")
      yield* play.expect(contentLocator).toBeAbsent()
      yield* play.expect(statusLocator).toHaveText("closed")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
