import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { RadioGroup } from "../src/radio-group.ts"

const HarnessEvents = UiSchema.TaggedEnum({
  Picked: { value: Schema.String }
})

const HarnessProps = Schema.Struct({
  initial: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  disabled: Schema.optional(Schema.Boolean),
  disabledItem: Schema.optional(Schema.Boolean),
  readOnly: Schema.optional(Schema.Boolean),
  keepMounted: Schema.optional(Schema.Boolean),
  required: Schema.optional(Schema.Boolean),
  invalid: Schema.optional(Schema.Boolean)
})

const HarnessMessage = UiSchema.TaggedEnum({
  Picked: { value: Schema.String }
})

type ItemValue = "inbox" | "decisions" | "archived"

const labels: Readonly<Record<ItemValue, string>> = {
  inbox: "Inbox",
  decisions: "Decisions",
  archived: "Archived"
}

const values: ReadonlyArray<ItemValue> = ["inbox", "decisions", "archived"]

const Harness = Html.component({
  name: "RadioGroupHarness",
  props: HarnessProps,
  model: Schema.Struct({ value: Schema.NullOr(Schema.String) }),
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: ($) => ({ value: $.props.initial ?? null }),
  update: {
    Picked: ($, { value }) =>
      $.evolve({ value }).emit(HarnessEvents.Picked({ value }))
  },
  view: (h, model) => {
    const items = values.map((value) => ({
      value,
      ...(value === "archived" && h.props.disabledItem === true
        ? { disabled: true }
        : {})
    }))
    return h.div(
      RadioGroup(h, {
        props: {
          value: model.value,
          items,
          disabled: h.props.disabled,
          readOnly: h.props.readOnly,
          required: h.props.required,
          invalid: h.props.invalid,
          name: h.props.name
        },
        onEmit: {
          Picked: ({ value }) => HarnessMessage.Picked({ value })
        },
        view: (group) =>
          group
            .root(h.div.class("caller-group").attr("aria-label", "Storage"))
            .children(
              items.map((item) =>
                group
                  .radio({
                    element: h.button
                      .class("caller-radio")
                      .attr("aria-label", labels[item.value]),
                    value: item.value
                  })
                  .children(
                    group
                      .indicator({
                        element: h.span.class("caller-indicator"),
                        value: item.value,
                        keepMounted: h.props.keepMounted
                      })
                      ?.attr("data-caller-indicator", item.value)
                  )
              )
            )
      }),
      h.span
        .attr("role", "status")
        .children(model.value ?? "none")
    )
  }
})

const groupLocator = HtmlLocator.role("radiogroup", { name: "Storage" })
const inboxLocator = HtmlLocator.role("radio", { name: "Inbox" })
const decisionsLocator = HtmlLocator.role("radio", { name: "Decisions" })
const archivedLocator = HtmlLocator.role("radio", { name: "Archived" })
const indicatorLocator = Locator.attr("data-slot", "radio-group-indicator")
const statusLocator = Locator.attr("role", "status")

describe("RadioGroup", () => {
  it.effect("renders the decorated group, radios, checked indicator and dot", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        initial: "inbox"
      })

      scene
        .expect(groupLocator).toHaveAttributes({
          class: "caller-group review-desk-radio-group",
          role: "radiogroup",
          "aria-label": "Storage",
          "data-slot": "radio-group",
          "data-disabled": false,
          "data-readonly": false,
          "data-required": false
        })
        .expect(inboxLocator).toHaveAttributes({
          class: "caller-radio review-desk-radio-group-item",
          type: "button",
          role: "radio",
          "aria-checked": "true",
          "data-slot": "radio-group-item",
          "data-checked": "",
          "data-disabled": false,
          tabindex: "0"
        })
        .expect(inboxLocator).toHaveAttribute("data-unchecked", false)
        .expect(decisionsLocator).toHaveAttributes({
          "aria-checked": "false",
          tabindex: "-1"
        })
        .expect(decisionsLocator).toHaveAttribute("data-checked", false)
        .expect(Locator.inside(inboxLocator, indicatorLocator))
        .toHaveAttributes({
          class: "caller-indicator review-desk-radio-group-indicator",
          "data-slot": "radio-group-indicator",
          "data-checked": "",
          "data-caller-indicator": "inbox",
          "aria-hidden": "true"
        })
        .expect(Locator.inside(inboxLocator, indicatorLocator)).toHaveAttribute("data-unchecked", false)
        .expect(Locator.inside(decisionsLocator, indicatorLocator)).toHaveCount(0)
        .expect(statusLocator).toHaveText("inbox")
    }))

  it.effect("picks a radio and reports it once through the typed event", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { initial: "inbox" })

      yield* play.click(decisionsLocator)
      yield* play.expect(decisionsLocator).toHaveAttributes({
        "aria-checked": "true",
        tabindex: "0"
      })
      yield* play.expect(inboxLocator).toHaveAttributes({
        "aria-checked": "false",
        tabindex: "-1"
      })
      yield* play.expect(statusLocator).toHaveText("decisions")
      yield* play.expect(Locator.inside(decisionsLocator, indicatorLocator)).toExist()
      yield* play.expect(Locator.inside(inboxLocator, indicatorLocator)).toHaveCount(0)

      yield* play.click(decisionsLocator)
      yield* play.expect(statusLocator).toHaveText("decisions")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Picked({ value: "decisions" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("moves focus and picks with arrow keys, wrapping and skipping disabled items", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "inbox",
        disabledItem: true
      })

      yield* play.expect(archivedLocator).toBeDisabled()
      yield* play.keydown(inboxLocator, "ArrowDown")
      yield* play.expect(decisionsLocator).toBeFocused()
      yield* play.expect(decisionsLocator)
        .toHaveAttribute("aria-checked", "true")
      yield* play.keydown(decisionsLocator, "ArrowDown")
      yield* play.expect(inboxLocator).toBeFocused()
      yield* play.expect(inboxLocator).toHaveAttribute("aria-checked", "true")
      yield* play.keydown(inboxLocator, "ArrowUp")
      yield* play.expect(decisionsLocator).toBeFocused()
      yield* play.keydown(decisionsLocator, "ArrowLeft")
      yield* play.expect(inboxLocator).toBeFocused()
      yield* play.keydown(inboxLocator, "ArrowRight")
      yield* play.expect(decisionsLocator).toBeFocused()
      yield* play.expect(statusLocator).toHaveText("decisions")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Picked({ value: "decisions" }),
        HarnessEvents.Picked({ value: "inbox" }),
        HarnessEvents.Picked({ value: "decisions" }),
        HarnessEvents.Picked({ value: "inbox" }),
        HarnessEvents.Picked({ value: "decisions" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps a read-only group navigable without picking", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "inbox",
        readOnly: true
      })

      yield* play.expect(groupLocator).toHaveAttribute("aria-readonly", "true")
      yield* play.expect(groupLocator).toHaveAttribute("data-readonly", "")
      yield* play.keydown(inboxLocator, "ArrowDown")
      yield* play.expect(decisionsLocator).toBeFocused()
      yield* play.expect(decisionsLocator).toHaveAttribute("tabindex", "0")
      yield* play.expect(inboxLocator).toHaveAttribute("aria-checked", "true")
      yield* play.expect(decisionsLocator)
        .toHaveAttribute("aria-checked", "false")
      yield* play.click(decisionsLocator)
      yield* play.expect(inboxLocator).toHaveAttribute("aria-checked", "true")
      yield* play.expect(statusLocator).toHaveText("inbox")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("submits the picked value by name and exposes required and invalid state", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        initial: "inbox",
        name: "storage",
        required: true,
        invalid: true
      })

      scene
        .expect(groupLocator).toHaveAttributes({
          "aria-label": "Storage",
          "aria-required": "true",
          "aria-invalid": "true",
          "data-required": ""
        })
        .expect(inboxLocator).toHaveAttribute("aria-invalid", false)
        .expect(decisionsLocator).toHaveAttribute("aria-invalid", false)
        .expect(Locator.attr("name", "storage")).toHaveAttributes({
          type: "hidden",
          name: "storage",
          value: "inbox"
        })
    }))

  it.effect("disables every radio and ignores clicks when the group is disabled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "inbox",
        disabled: true
      })

      yield* play.expect(groupLocator).toHaveAttribute("data-disabled", "")
      yield* play.expect(inboxLocator).toBeDisabled()
      yield* play.expect(decisionsLocator).toBeDisabled()
      yield* play.expect(decisionsLocator).toHaveAttribute("tabindex", "-1")
      yield* play.fire(decisionsLocator, "click", {})
      yield* play.expect(inboxLocator).toHaveAttribute("aria-checked", "true")
      yield* play.expect(decisionsLocator)
        .toHaveAttribute("aria-checked", "false")
      yield* play.expect(statusLocator).toHaveText("inbox")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps an unchecked indicator mounted when asked and marks its state", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: "inbox",
        keepMounted: true
      })

      yield* play.expect(Locator.inside(decisionsLocator, indicatorLocator))
        .toHaveAttributes({
          class: "caller-indicator review-desk-radio-group-indicator",
          "data-slot": "radio-group-indicator",
          "data-checked": false,
          "data-caller-indicator": "decisions"
        })
      yield* play.expect(Locator.inside(decisionsLocator, indicatorLocator))
        .toHaveAttribute("data-unchecked")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
