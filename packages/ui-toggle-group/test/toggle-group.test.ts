import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { ToggleGroup } from "../src/toggle-group.ts"

const HarnessEvents = UiSchema.TaggedEnum({
  Toggled: { value: Schema.Array(Schema.String) }
})

const HarnessProps = Schema.Struct({
  initial: Schema.Array(Schema.String),
  multiple: Schema.optional(Schema.Boolean),
  orientation: Schema.optional(
    Schema.Literals(["horizontal", "vertical"])
  ),
  disabled: Schema.optional(Schema.Boolean),
  disabledItem: Schema.optional(Schema.Boolean),
  loopFocus: Schema.optional(Schema.Boolean),
  variant: Schema.optional(
    Schema.Literals(["default", "segment", "outline"])
  ),
  size: Schema.optional(Schema.Literals(["default", "sm", "lg"])),
  spacing: Schema.optional(Schema.Number)
})

const HarnessMessage = UiSchema.TaggedEnum({
  Toggled: { value: Schema.Array(Schema.String) }
})

type ItemValue = "all" | "active" | "archived"

const labels: Readonly<Record<ItemValue, string>> = {
  all: "All",
  active: "Active",
  archived: "Archived"
}

const values: ReadonlyArray<ItemValue> = ["all", "active", "archived"]

const Harness = Html.component({
  name: "ToggleGroupHarness",
  props: HarnessProps,
  model: Schema.Struct({ value: Schema.Array(Schema.String) }),
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: ($) => ({ value: $.props.initial }),
  update: {
    Toggled: ($, { value }) =>
      $.evolve({ value }).emit(HarnessEvents.Toggled({ value }))
  },
  view: (h, model) => {
    const items = values.map((value) => ({
      value,
      ...(value === "archived" && h.props.disabledItem === true
        ? { disabled: true }
        : {})
    }))
    return h.div(
      ToggleGroup(h, {
        props: {
          value: model.value,
          items,
          multiple: h.props.multiple,
          orientation: h.props.orientation,
          disabled: h.props.disabled,
          loopFocus: h.props.loopFocus
        },
        onEmit: {
          Toggled: ({ value }) => HarnessMessage.Toggled({ value })
        },
        variant: h.props.variant,
        size: h.props.size,
        spacing: h.props.spacing,
        view: (group) =>
          group
            .root(h.div.class("caller-group").attr("aria-label", "View"))
            .children(
              items.map((item) =>
                group
                  .item({
                    element: h.button
                      .class("caller-item")
                      .attr("data-caller", item.value),
                    value: item.value
                  })
                  .children(labels[item.value])
              )
            )
      }),
      h.span
        .attr("role", "status")
        .children(model.value.join(","))
    )
  }
})

const groupLocator = HtmlLocator.role("group", { name: "View" })
const allLocator = HtmlLocator.role("button", { name: "All" })
const activeLocator = HtmlLocator.role("button", { name: "Active" })
const archivedLocator = HtmlLocator.role("button", { name: "Archived" })
const statusLocator = Locator.attr("role", "status")

describe("ToggleGroup", () => {
  it.effect("keeps the selection and events of two sibling groups independent", () =>
    Effect.gen(function*() {
      const Pair = Html.component({
        name: "ToggleGroupPair",
        model: Schema.Struct({ selected: Schema.Array(Schema.String) }),
        message: HarnessMessage,
        events: HarnessEvents
      }).make({
        init: () => ({ selected: [] }),
        update: {
          Toggled: ($, { value }) =>
            $.evolve({ selected: value }).emit(HarnessEvents.Toggled({ value }))
        },
        view: (h, { selected }) =>
          h.div(
            ["Color", "Shape"].map((key) =>
              ToggleGroup(h, {
                key,
                props: {
                  items: [{ value: key }],
                  value: selected.filter((item) => item === key)
                },
                onEmit: {
                  Toggled: ({ value }) => HarnessMessage.Toggled({
                    value: [...selected.filter((item) => item !== key), ...value]
                  })
                },
                view: (group) =>
                  group.root(h.div.attr("aria-label", key)).children(
                    group.item({ element: h.button.attr("aria-label", key), value: key }).children(key)
                  )
              })
            )
          )
      })
      const play = yield* HtmlPlay.make(Pair, {})
      const color = HtmlLocator.role("button", { name: "Color" })
      const shape = HtmlLocator.role("button", { name: "Shape" })
      yield* play.click(color)
      yield* play.expect(shape).toHaveAttribute("aria-pressed", "false")
      yield* play.click(shape)
      yield* play.expect(color).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(shape).toHaveAttribute("aria-pressed", "true")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Toggled({ value: ["Color"] }),
        HarnessEvents.Toggled({ value: ["Color", "Shape"] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("renders the decorated root and items with their variant, size and spacing", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        initial: ["all"],
        variant: "segment",
        size: "sm",
        spacing: 0
      })

      scene
        .expect(groupLocator).toHaveAttributes({
          class: "caller-group review-desk-toggle-group",
          role: "group",
          "aria-label": "View",
          "data-slot": "toggle-group",
          "data-variant": "segment",
          "data-size": "sm",
          "data-spacing": "0",
          "data-orientation": "horizontal",
          "data-multiple": false,
          "data-disabled": false,
          style: "--gap:0"
        })
        .expect(allLocator).toHaveAttributes({
          class: "caller-item review-desk-toggle-group-item",
          type: "button",
          "aria-pressed": "true",
          "data-slot": "toggle-group-item",
          "data-variant": "segment",
          "data-size": "sm",
          "data-spacing": "0",
          "data-caller": "all",
          tabindex: "0"
        })
        .expect(allLocator).toHaveAttribute("data-pressed")
        .expect(activeLocator).toHaveAttributes({
          "aria-pressed": "false",
          "data-caller": "active",
          tabindex: "-1"
        })
        .expect(activeLocator).toHaveAttribute("data-pressed", false)
        .expect(statusLocator).toHaveText("all")
    }))

  it.effect("keeps one choice pressed at a time and reports the typed value", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { initial: ["all"] })

      yield* play.expect(groupLocator).toHaveAttributes({
        "data-variant": "default",
        "data-size": "default",
        "data-spacing": "2",
        style: "--gap:2"
      })
      yield* play.expect(allLocator).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(activeLocator)
        .toHaveAttribute("aria-pressed", "false")

      yield* play.click(activeLocator)
      yield* play.expect(activeLocator)
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(allLocator).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("active")

      yield* play.click(activeLocator)
      yield* play.expect(activeLocator)
        .toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("")

      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Toggled({ value: ["active"] }),
        HarnessEvents.Toggled({ value: [] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("adds and removes values when multiple is set", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: ["all"],
        multiple: true
      })

      yield* play.click(activeLocator)
      yield* play.expect(allLocator).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(activeLocator)
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(statusLocator).toHaveText("all,active")

      yield* play.click(allLocator)
      yield* play.expect(allLocator).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("active")

      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Toggled({ value: ["all", "active"] }),
        HarnessEvents.Toggled({ value: ["active"] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("moves focus with the arrow, Home and End keys of the chosen orientation", () =>
    Effect.gen(function*() {
      const vertical = yield* HtmlPlay.make(Harness, {
        initial: ["all"],
        orientation: "vertical"
      })

      yield* vertical.expect(groupLocator)
        .toHaveAttribute("data-orientation", "vertical")
      yield* vertical.focus(allLocator)
      yield* vertical.expect(allLocator).toBeFocused()
      yield* vertical.keydown(allLocator, "ArrowRight")
      yield* vertical.expectIgnored()
      yield* vertical.expect(allLocator).toBeFocused()
      yield* vertical.keydown(allLocator, "ArrowDown")
      yield* vertical.expect(activeLocator).toBeFocused()
      yield* vertical.keydown(activeLocator, "ArrowUp")
      yield* vertical.expect(allLocator).toBeFocused()
      yield* vertical.keydown(allLocator, "End")
      yield* vertical.expect(archivedLocator).toBeFocused()
      yield* vertical.keydown(archivedLocator, "Home")
      yield* vertical.expect(allLocator).toBeFocused()
      expect(vertical.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("skips disabled items and ignores clicks while disabled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: ["all"],
        disabledItem: true
      })

      yield* play.expect(archivedLocator).toBeDisabled()
      yield* play.fire(archivedLocator, "click", {})
      yield* play.expect(archivedLocator)
        .toHaveAttribute("aria-pressed", "false")
      yield* play.expect(statusLocator).toHaveText("all")
      yield* play.keydown(allLocator, "End")
      yield* play.expect(activeLocator).toBeFocused()
      yield* play.keydown(allLocator, "ArrowLeft")
      yield* play.expect(activeLocator).toBeFocused()
      expect(play.root.emitted).toStrictEqual([])

      const disabled = yield* HtmlPlay.make(Harness, {
        initial: ["all"],
        disabled: true
      })
      yield* disabled.expect(groupLocator).toHaveAttribute("data-disabled")
      yield* disabled.expect(allLocator).toBeDisabled()
      yield* disabled.fire(allLocator, "click", {})
      yield* disabled.expect(allLocator)
        .toHaveAttribute("aria-pressed", "true")
      yield* disabled.expect(statusLocator).toHaveText("all")
      expect(disabled.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps an outline variant's pressed item and passes labelled content", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        initial: [],
        variant: "outline",
        size: "lg",
        spacing: 0
      })

      yield* play.expect(groupLocator).toHaveAttributes({
        "data-variant": "outline"
      })
      yield* play.expect(allLocator).toHaveAttributes({
        "data-variant": "outline",
        "data-size": "lg"
      })
      yield* play.expect(allLocator).toHaveText("All")
      yield* play.click(allLocator)
      yield* play.expect(allLocator)
        .toHaveAttribute("aria-pressed", "true")
      yield* play.expect(statusLocator).toHaveText("all")
      expect(play.root.emitted).toStrictEqual([
        HarnessEvents.Toggled({ value: ["all"] })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
