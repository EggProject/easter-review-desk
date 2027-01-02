import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  TargetSelect,
  TargetSelectEvents,
  TargetSelectProps
} from "../src/target-select.ts"
import type { TargetSelectLabels } from "../src/target-select.ts"

const labelsHu: TargetSelectLabels = {
  none: "Nincs megadva",
  unavailable:
    "Ez a cél már nem érhető el. Válassz másikat, vagy töröld a kiválasztást."
}

const labelsEn: TargetSelectLabels = {
  none: "Not set",
  unavailable:
    "This target is no longer available. Choose another or clear the selection."
}

interface PropsOverrides {
  readonly id?: string
  readonly label?: string
  readonly choices?: ReadonlyArray<string>
  readonly value?: string
  readonly labels?: TargetSelectLabels
  readonly disabled?: boolean
}

const props = (overrides: PropsOverrides = {}): TargetSelectProps => ({
  id: overrides.id ?? "session-select",
  label: overrides.label ?? "Munkamenet",
  choices: overrides.choices ?? ["alpha", "beta"],
  value: overrides.value ?? "",
  labels: overrides.labels ?? labelsHu,
  disabled: overrides.disabled ?? false
})

const TargetSelectHarness = Html.component({
  name: "TargetSelectHarness",
  props: TargetSelectProps,
  model: Schema.Struct({
    value: Schema.String,
    selections: Schema.Number
  }),
  message: TargetSelectEvents,
  events: TargetSelectEvents
}).make({
  init: ($) => ({ value: $.props.value, selections: 0 }),
  update: {
    Selected: ($, { value }) =>
      $.evolve({ value, selections: $.model.selections + 1 }).emit(
        TargetSelectEvents.Selected({ value })
      )
  },
  view: (h, model) =>
    h.div(
      h.p
        .attr("role", "status")
        .children(`${String(model.selections)}:${model.value}`),
      TargetSelect(h, {
        props: { ...h.props, value: model.value },
        onEmit: (event) => event
      })
    )
})

const classTokens = (value: string | undefined) =>
  (value ?? "").split(/\s+/).filter((token) => token !== "")

describe("TargetSelect", () => {
  it.effect("renders the field, label, trigger and value with the caller's labels", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(TargetSelectHarness, props())
      const field = Locator.attr("data-slot", "field")
      const label = Locator.attr("data-slot", "field-label")
      const trigger = HtmlLocator.role("combobox", { name: "Munkamenet" })
      const value = Locator.attr("data-slot", "select-value")

      yield* play.expect(field).toHaveAttributes({
        role: "group",
        "data-slot": "field",
        "data-orientation": "vertical"
      })
      yield* play.expect(field).toHaveAttribute("data-invalid", false)
      yield* play.expect(field).toHaveAttribute("data-disabled", false)
      const fieldAttrs = play.root.get(field).attrs
      if (fieldAttrs === undefined) {
        return yield* Effect.die(new Error("TargetSelect: field must be an element"))
      }
      expect(classTokens(fieldAttrs.class)).toEqual(
        expect.arrayContaining([
          "review-desk-field",
          "review-desk-target-select"
        ])
      )
      yield* play.expect(label).toHaveAttributes({
        "data-slot": "field-label",
        for: "session-select"
      })
      yield* play.expect(label).toHaveText("Munkamenet")
      yield* play.expect(trigger).toHaveAttributes({
        id: "session-select",
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "aria-expanded": "false",
        "data-slot": "select-trigger",
        "data-size": "default",
        "aria-invalid": false,
        "aria-describedby": false
      })
      const triggerAttrs = play.root.get(trigger).attrs
      if (triggerAttrs === undefined) {
        return yield* Effect.die(
          new Error("TargetSelect: trigger must be an element")
        )
      }
      expect(classTokens(triggerAttrs.class)).toEqual(
        expect.arrayContaining([
          "review-desk-select-trigger",
          "review-desk-target-select-trigger"
        ])
      )
      yield* play.expect(value).toHaveAttributes({
        "data-slot": "select-value",
        class: "review-desk-select-value"
      })
      yield* play.expect(value).toHaveText(labelsHu.none)
      yield* play
        .expect(Locator.className("review-desk-select-icon"))
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "field-error")).toBeAbsent()
      yield* play.expect(Locator.attr("role", "status")).toHaveText("0:")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the saved choice in the trigger", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        TargetSelectHarness,
        props({ value: "beta" })
      )
      const trigger = HtmlLocator.role("combobox", { name: "Munkamenet" })
      const value = Locator.attr("data-slot", "select-value")

      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText("beta")
      yield* play.expect(value).toHaveAttribute("data-placeholder", false)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the choice order, encodes a target named none and reports picked and cleared choices", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        TargetSelectHarness,
        props({ choices: ["none", "alpha", "beta"] })
      )
      const trigger = HtmlLocator.role("combobox", { name: "Munkamenet" })
      const value = Locator.attr("data-slot", "select-value")
      const group = Locator.attr("data-slot", "select-group")

      yield* play.click(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(group).toHaveText(
        labelsHu.none + "none" + "alpha" + "beta"
      )
      yield* play.expect(HtmlLocator.role("option", { name: "alpha" }))
        .toHaveAttribute("aria-selected", "false")

      yield* play.click(HtmlLocator.role("option", { name: "alpha" }))
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText("alpha")
      yield* play.expect(Locator.attr("role", "status")).toHaveText("1:alpha")
      expect(play.root.emitted).toStrictEqual([
        TargetSelectEvents.Selected({ value: "alpha" })
      ])

      yield* play.click(trigger)
      yield* play.expect(HtmlLocator.role("option", { name: "alpha" }))
        .toHaveAttribute("aria-selected", "true")
      yield* play.expect(
        Locator.inside(
          HtmlLocator.role("option", { name: "alpha" }),
          Locator.className("review-desk-select-indicator")
        )
      ).toExist()

      yield* play.click(HtmlLocator.role("option", { name: labelsHu.none }))
      yield* play.expect(value).toHaveText(labelsHu.none)
      yield* play.expect(Locator.attr("role", "status")).toHaveText("2:")
      expect(play.root.emitted).toStrictEqual([
        TargetSelectEvents.Selected({ value: "alpha" }),
        TargetSelectEvents.Selected({ value: "" })
      ])

      yield* play.click(trigger)
      yield* play.click(HtmlLocator.role("option", { name: "none" }))
      yield* play.expect(value).toHaveText("none")
      yield* play.expect(Locator.attr("role", "status")).toHaveText("3:none")
      expect(play.root.emitted).toStrictEqual([
        TargetSelectEvents.Selected({ value: "alpha" }),
        TargetSelectEvents.Selected({ value: "" }),
        TargetSelectEvents.Selected({ value: "none" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps a missing saved choice disabled, links its error and clears it after another choice", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        TargetSelectHarness,
        props({ value: "missing" })
      )
      const field = Locator.attr("data-slot", "field")
      const trigger = HtmlLocator.role("combobox", { name: "Munkamenet" })
      const value = Locator.attr("data-slot", "select-value")
      const content = Locator.attr("data-slot", "select-content")

      yield* play.expect(field).toHaveAttribute("data-invalid", "true")
      yield* play.expect(field).toHaveAttribute("data-disabled", false)
      yield* play.expect(trigger).toHaveAttribute("aria-invalid", "true")
      yield* play.expect(trigger).toHaveAttribute(
        "aria-describedby",
        "session-select-error"
      )
      yield* play.expect(Locator.attr("id", "session-select-error"))
        .toHaveAttributes({
          role: "alert",
          "data-slot": "field-error",
          class: "review-desk-field-error"
        })
      yield* play.expect(Locator.attr("id", "session-select-error"))
        .toHaveText(labelsHu.unavailable)
      yield* play.expect(HtmlLocator.role("alert")).toHaveCount(1)
      yield* play.expect(value).toHaveText("missing")

      yield* play.click(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(Locator.attr("data-slot", "select-group")).toHaveText(
        labelsHu.none + "missing" + "alpha" + "beta"
      )
      const missing = HtmlLocator.role("option", { name: "missing" })
      yield* play.expect(missing).toHaveAttributes({
        "aria-disabled": "true",
        "aria-selected": "true"
      })
      yield* play.expect(missing).toHaveAttribute("data-disabled")
      yield* play.expect(missing).toHaveAttribute("data-highlighted")
      yield* play.keydown(content, "Enter")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(Locator.attr("role", "status")).toHaveText("0:missing")
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(HtmlLocator.role("option", { name: "alpha" }))
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText("alpha")
      yield* play.expect(Locator.attr("role", "status")).toHaveText("1:alpha")
      yield* play.expect(field).toHaveAttribute("data-invalid", false)
      yield* play.expect(trigger).toHaveAttribute("aria-invalid", false)
      yield* play.expect(trigger).toHaveAttribute("aria-describedby", false)
      yield* play.expect(Locator.attr("id", "session-select-error"))
        .toBeAbsent()
      yield* play.expect(HtmlLocator.role("alert")).toHaveCount(0)
      expect(play.root.emitted).toStrictEqual([
        TargetSelectEvents.Selected({ value: "alpha" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("marks the field and trigger disabled without opening or reporting a choice", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        TargetSelectHarness,
        props({ choices: ["alpha", "beta"], value: "beta", disabled: true })
      )
      const field = Locator.attr("data-slot", "field")
      const trigger = HtmlLocator.role("combobox", { name: "Munkamenet" })

      yield* play.expect(field).toHaveAttribute("data-disabled", "true")
      yield* play.expect(trigger).toBeDisabled()
      yield* play.expect(trigger).toHaveAttribute("data-disabled")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(trigger).toBeFocused(false)
      yield* play.expect(Locator.attr("data-slot", "select-value")).toHaveText(
        "beta"
      )
      yield* play.expect(Locator.attr("role", "status")).toHaveText("0:beta")
      expect(play.root.emitted).toStrictEqual([])

      play.root.setProps(props({ value: "beta", disabled: false }))
      yield* play.expect(trigger).toBeEnabled()
      yield* play.click(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.click(HtmlLocator.role("option", { name: "alpha" }))
      expect(play.root.emitted).toStrictEqual([
        TargetSelectEvents.Selected({ value: "alpha" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("carries both the invalid and disabled flags for a disabled missing choice", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        TargetSelectHarness,
        props({ value: "missing", disabled: true })
      )
      const field = Locator.attr("data-slot", "field")

      yield* play.expect(field).toHaveAttributes({
        role: "group",
        "data-slot": "field"
      })
      yield* play.expect(field).toHaveAttribute("data-invalid", "true")
      yield* play.expect(field).toHaveAttribute("data-disabled", "true")
      yield* play.expect(
        HtmlLocator.role("combobox", { name: "Munkamenet" })
      ).toBeDisabled()
      yield* play.expect(Locator.attr("id", "session-select-error")).toHaveText(
        labelsHu.unavailable
      )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens with the keyboard, picks the next choice and closes on Escape", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(TargetSelectHarness, props())
      const trigger = HtmlLocator.role("combobox", { name: "Munkamenet" })
      const content = Locator.attr("data-slot", "select-content")
      const value = Locator.attr("data-slot", "select-value")
      const noneOption = HtmlLocator.role("option", { name: labelsHu.none })
      const alpha = HtmlLocator.role("option", { name: "alpha" })

      yield* play.keydown(trigger, "ArrowDown")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(noneOption).toHaveAttribute("data-highlighted")
      yield* play.keydown(content, "ArrowDown")
      yield* play.expect(alpha).toHaveAttribute("data-highlighted")
      yield* play.keydown(content, "Enter")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText("alpha")
      yield* play.expect(Locator.attr("role", "status")).toHaveText("1:alpha")
      expect(play.root.emitted).toStrictEqual([
        TargetSelectEvents.Selected({ value: "alpha" })
      ])

      yield* play.keydown(trigger, "ArrowDown")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(alpha).toHaveAttribute("aria-selected", "true")
      yield* play.keydown(content, "Escape")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText("alpha")
      expect(play.root.emitted).toStrictEqual([
        TargetSelectEvents.Selected({ value: "alpha" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("updates its labels and error while keeping the saved value", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        TargetSelect,
        props({ value: "beta" })
      )
      const value = Locator.attr("data-slot", "select-value")

      scene
        .expect(value)
        .toHaveText("beta")
        .props((current) => ({
          ...current,
          label: "Session",
          labels: labelsEn
        }))
        .expect(Locator.attr("data-slot", "field-label"))
        .toHaveText("Session")
        .expect(HtmlLocator.role("combobox", { name: "Session" }))
        .toHaveAttribute("aria-expanded", "false")
        .expect(value)
        .toHaveText("beta")
        .props((current) => ({ ...current, value: "missing" }))
        .expect(HtmlLocator.role("combobox", { name: "Session" }))
        .toHaveAttribute("aria-describedby", "session-select-error")
        .expect(Locator.attr("id", "session-select-error"))
        .toHaveText(labelsEn.unavailable)
        .props((current) => ({ ...current, value: "alpha" }))
        .expect(value)
        .toHaveText("alpha")
        .expect(HtmlLocator.role("combobox", { name: "Session" }))
        .toHaveAttribute("aria-invalid", false)
        .expect(HtmlLocator.role("combobox", { name: "Session" }))
        .toHaveAttribute("aria-describedby", false)
        .expect(Locator.attr("id", "session-select-error"))
        .toBeAbsent()
    }))
})
