import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Select, SelectEvents } from "../src/select.ts"

const words = {
  hu: {
    label: "Cél",
    placeholder: "Válassz célt",
    group: "Színek",
    red: "Piros",
    blue: "Kék",
    green: "Zöld"
  },
  en: {
    label: "Target",
    placeholder: "Choose a target",
    group: "Colors",
    red: "Red",
    blue: "Blue",
    green: "Green"
  }
} as const

const SelectHarness = Html.component({
  name: "SelectHarness",
  props: Schema.Struct({
    language: Schema.Literals(["hu", "en"]),
    size: Schema.Literals(["sm", "default"])
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    value: Schema.NullOr(Schema.String)
  }),
  message: SelectEvents,
  events: SelectEvents
}).make({
  init: () => ({ open: false, value: null }),
  update: {
    RequestedOpen: ($, { reason }) =>
      $.evolve({ open: true }).emit(SelectEvents.RequestedOpen({ reason })),
    RequestedClose: ($, { reason }) =>
      $.evolve({ open: false }).emit(SelectEvents.RequestedClose({ reason })),
    Picked: ($, { reason, value }) => {
      if (typeof value !== "string") return $.model
      return $.evolve({ value }).emit(SelectEvents.Picked({ value, reason }))
    },
    Settled: ($, { open }) => $.emit(SelectEvents.Settled({ open }))
  },
  view: (h, model) => {
    const labels = words[h.props.language]
    const items = [
      { value: "red", label: labels.red },
      { value: "blue", label: labels.blue },
      { value: "green", label: labels.green, disabled: true }
    ]
    return h.div.class("select-harness").children(
      h.span.attr("role", "status").children(model.value ?? "none"),
      Select(h, {
        props: {
          open: model.open,
          value: model.value,
          items,
          placeholder: labels.placeholder
        },
        onEmit: (event) => event,
        view: (select) =>
          h.div.class("select-field").children(
            select
              .trigger({
                element: h.button.attr("aria-label", labels.label),
                size: h.props.size
              })
              .children(select.value(h.span)),
            select.portal(h.div).children(
              select.content(h.div).children(
                select.scrollUpButton({ element: h.div }),
                select.list(h.div).children(
                  select.group({ element: h.div, group: "colors" }).children(
                    select
                      .groupLabel({ element: h.div, group: "colors" })
                      .children(labels.group),
                    select.item({ element: h.div, value: "red" }).children(
                      select.itemText(h.div).children(labels.red),
                      select.itemIndicator({ element: h.span, value: "red" })
                    ),
                    select.item({ element: h.div, value: "blue" }).children(
                      select.itemText(h.div).children(labels.blue),
                      select.itemIndicator({ element: h.span, value: "blue" })
                    ),
                    select.item({ element: h.div, value: "green" }).children(
                      select.itemText(h.div).children(labels.green),
                      select.itemIndicator({ element: h.span, value: "green" })
                    )
                  ),
                  select.separator(h.div)
                ),
                select.scrollDownButton({ element: h.div })
              )
            )
          )
      })
    )
  }
})

describe("Select", () => {
  it.effect("opens its grouped options, shows the selected value and closes after a pick", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SelectHarness, {
        language: "hu",
        size: "default"
      })
      const labels = words.hu
      const trigger = HtmlLocator.role("combobox", { name: labels.label })
      const content = Locator.attr("data-slot", "select-content")
      const value = Locator.attr("data-slot", "select-value")
      const label = Locator.attr("data-slot", "select-label")
      const indicator = Locator.className("review-desk-select-indicator")
      const group = Locator.attr("data-slot", "select-group")
      const red = HtmlLocator.role("option", { name: labels.red })
      const blue = HtmlLocator.role("option", { name: labels.blue })
      const green = HtmlLocator.role("option", { name: labels.green })

      yield* play.expect(trigger).toHaveAttributes({
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "aria-expanded": "false",
        "data-slot": "select-trigger",
        "data-size": "default",
        class: "review-desk-select-trigger"
      })
      yield* play.expect(trigger).toHaveAttribute("data-placeholder")
      yield* play.expect(value).toHaveAttributes({
        "data-slot": "select-value",
        class: "review-desk-select-value"
      })
      yield* play.expect(value).toHaveAttribute("data-placeholder")
      yield* play.expect(value).toHaveText(labels.placeholder)
      yield* play.expect(Locator.className("review-desk-select-icon")).toExist()
      yield* play.expect(
        Locator.inside(
          Locator.className("review-desk-select-icon"),
          Locator.tag("svg")
        )
      ).toExist()
      yield* play.expect(indicator).toBeAbsent()
      yield* play.expect(content).toHaveAttributes({
        "data-slot": "select-content",
        "data-align-trigger": "true",
        class: "review-desk-select-content"
      })
      yield* play.expect(content).toHaveAttribute("data-closed")
      yield* play.expect(group).toHaveAttributes({
        role: "group",
        "data-slot": "select-group",
        class: "review-desk-select-group"
      })
      yield* play.expect(label).toHaveAttributes({
        "data-slot": "select-label",
        class: "review-desk-select-label"
      })
      yield* play.expect(label).toHaveText(labels.group)
      yield* play.expect(Locator.attr("data-slot", "select-separator"))
        .toHaveAttributes({
          role: "separator",
          class: "review-desk-select-separator"
        })

      const groupAttrs = play.root.get(group).attrs
      const labelAttrs = play.root.get(label).attrs
      if (groupAttrs === undefined || labelAttrs === undefined) {
        return yield* Effect.die(new Error("Select: group and label must be elements"))
      }
      const labelledBy = groupAttrs["aria-labelledby"]
      const labelId = labelAttrs["id"]
      expect(labelledBy).toBeDefined()
      expect(labelId).toBeDefined()
      if (labelledBy === undefined || labelId === undefined) return
      expect(labelledBy).toBe(labelId)

      yield* play.click(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(trigger).toHaveAttribute("data-popup-open")
      yield* play.expect(content).toHaveAttribute("data-open")
      yield* play.expect(content).toHaveAttribute("data-closed", false)
      yield* play.expect(red).toHaveAttributes({
        role: "option",
        "data-slot": "select-item",
        class: "review-desk-select-item",
        "aria-selected": "false"
      })
      yield* play.expect(green).toHaveAttributes({
        "aria-disabled": "true",
        "aria-selected": "false"
      })
      yield* play.expect(green).toHaveAttribute("data-disabled")
      yield* play.expect(indicator).toBeAbsent()

      yield* play.click(blue)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText(labels.blue)
      yield* play.expect(value).toHaveAttribute("data-placeholder", false)
      yield* play.expect(trigger).toHaveAttribute("data-placeholder", false)
      yield* play.expect(Locator.attr("role", "status")).toHaveText("blue")
      yield* play.expect(content).toHaveAttribute("data-closed")
      yield* play.expect(blue).toBeAbsent()
      yield* play.click(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(blue).toHaveAttribute("aria-selected", "true")
      yield* play.expect(red).toHaveAttribute("aria-selected", "false")
      yield* play.expect(indicator).toHaveCount(1)
      yield* play.expect(Locator.inside(blue, indicator)).toExist()

      yield* play.keydown(content, "Escape")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      play.root.setProps({ language: "en", size: "sm" })
      const translatedTrigger = HtmlLocator.role("combobox", {
        name: words.en.label
      })
      yield* play.expect(translatedTrigger).toHaveAttribute("data-size", "sm")
      yield* play.expect(translatedTrigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText(words.en.blue)
      yield* play.expect(Locator.attr("data-slot", "select-label")).toHaveText(
        words.en.group
      )

      expect(play.root.emitted).toStrictEqual([
        SelectEvents.RequestedOpen({ reason: "trigger-press" }),
        SelectEvents.Picked({ value: "blue", reason: "item-press" }),
        SelectEvents.RequestedClose({ reason: "item-press" }),
        SelectEvents.RequestedOpen({ reason: "trigger-press" }),
        SelectEvents.RequestedClose({ reason: "escape-key" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("navigates and picks with the keyboard, ignores a disabled option and closes on Escape", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SelectHarness, {
        language: "hu",
        size: "default"
      })
      const labels = words.hu
      const trigger = HtmlLocator.role("combobox", { name: labels.label })
      const content = Locator.attr("data-slot", "select-content")
      const status = Locator.attr("role", "status")
      const red = HtmlLocator.role("option", { name: labels.red })
      const blue = HtmlLocator.role("option", { name: labels.blue })
      const green = HtmlLocator.role("option", { name: labels.green })
      const indicator = Locator.className("review-desk-select-indicator")

      yield* play.keydown(trigger, "ArrowDown")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(red).toHaveAttribute("data-highlighted")
      yield* play.expect(red).toHaveAttribute("tabindex", "0")
      yield* play.expect(blue).toHaveAttribute("data-highlighted", false)

      yield* play.keydown(content, "ArrowDown")
      yield* play.expect(blue).toHaveAttribute("data-highlighted")
      yield* play.expect(blue).toHaveAttribute("tabindex", "0")
      yield* play.expect(red).toHaveAttribute("tabindex", "-1")
      yield* play.keydown(content, "Enter")

      yield* play.expect(status).toHaveText("blue")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(content).toHaveAttribute("data-closed")
      yield* play.expect(blue).toBeAbsent()

      yield* play.keydown(trigger, "ArrowDown")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(blue).toHaveAttribute("aria-selected", "true")
      yield* play.expect(red).toHaveAttribute("aria-selected", "false")
      yield* play.expect(Locator.inside(blue, indicator)).toExist()
      yield* play.expect(blue).toHaveAttribute("data-highlighted")
      yield* play.keydown(content, "ArrowDown")
      yield* play.expect(green).toHaveAttribute("data-highlighted")
      yield* play.expect(green).toHaveAttribute("aria-disabled", "true")
      yield* play.expect(green).toHaveAttribute("data-disabled")
      yield* play.keydown(content, "Enter")
      yield* play.expect(status).toHaveText("blue")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")

      yield* play.keydown(content, "Escape")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(content).toHaveAttribute("data-closed")

      expect(play.root.emitted).toStrictEqual([
        SelectEvents.RequestedOpen({ reason: "list-navigation" }),
        SelectEvents.Picked({ value: "blue", reason: "item-press" }),
        SelectEvents.RequestedClose({ reason: "item-press" }),
        SelectEvents.RequestedOpen({ reason: "list-navigation" }),
        SelectEvents.RequestedClose({ reason: "escape-key" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
