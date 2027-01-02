import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  MarkCard,
  MarkCardEvents,
  MarkCardItem,
  MarkCardProps,
  isMarkCardColor
} from "../src/mark-card.ts"
import type { MarkCardLabels } from "../src/mark-card.ts"

const labelsHu: MarkCardLabels = {
  heading: "2. jelölés",
  color: "A 2. jelölés színe",
  remove: "A 2. jelölés törlése",
  image: "A 2. jelölés képe",
  note: "Megjegyzés",
  red: "Piros",
  blue: "Kék",
  green: "Zöld",
  yellow: "Sárga",
  purple: "Lila"
}

const labelsEn: MarkCardLabels = {
  heading: "Mark 2",
  color: "Color of mark 2",
  remove: "Delete mark 2",
  image: "Image of mark 2",
  note: "Comment",
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  purple: "Purple"
}

const dataUrl = "data:image/png;base64,AAAA"
const initialNote = "Írd ide a megjegyzést"

const trashPaths = [
  "M10 11v6",
  "M14 11v6",
  "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",
  "M3 6h18",
  "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
]

type ItemOverrides = {
  readonly id?: string
  readonly kind?: "element" | "area"
  readonly x?: number
  readonly y?: number
  readonly w?: number
  readonly h?: number
  readonly color?: MarkCardProps["item"]["color"]
  readonly note?: string
}

const item = (overrides: ItemOverrides = {}): MarkCardItem => ({
  mark: {
    id: overrides.id ?? "mark-1",
    kind: overrides.kind ?? "area",
    x: overrides.x ?? 0.25,
    y: overrides.y ?? 0.5,
    w: overrides.w ?? 0.5,
    h: overrides.h ?? 0.25
  },
  dataUrl,
  width: 640,
  height: 480,
  color: overrides.color ?? "blue",
  note: overrides.note ?? initialNote
})

interface PropsOverrides {
  readonly item?: MarkCardItem
  readonly sending?: boolean
  readonly labels?: MarkCardLabels
}

const props = (overrides: PropsOverrides = {}): MarkCardProps => ({
  item: overrides.item ?? item(),
  sending: overrides.sending ?? false,
  labels: overrides.labels ?? labelsHu
})

const MarkCardHarness = Html.component({
  name: "MarkCardHarness",
  props: MarkCardProps,
  model: Schema.Struct({
    item: MarkCardItem,
    colorChanges: Schema.Number,
    noteChanges: Schema.Number,
    removals: Schema.Number
  }),
  message: MarkCardEvents,
  events: MarkCardEvents
}).make({
  init: ($) => ({
    item: $.props.item,
    colorChanges: 0,
    noteChanges: 0,
    removals: 0
  }),
  update: {
    RequestedColorChange: ($, { id, color }) =>
      $.evolve({
        item: { ...$.model.item, color },
        colorChanges: $.model.colorChanges + 1
      }).emit(MarkCardEvents.RequestedColorChange({ id, color })),
    RequestedNoteChange: ($, { id, note }) =>
      $.evolve({
        item: { ...$.model.item, note },
        noteChanges: $.model.noteChanges + 1
      }).emit(MarkCardEvents.RequestedNoteChange({ id, note })),
    RequestedRemove: ($, { id }) =>
      $.evolve({ removals: $.model.removals + 1 }).emit(
        MarkCardEvents.RequestedRemove({ id })
      )
  },
  view: (h, model) =>
    h.div(
      h.p
        .attr("data-role", "harness-status")
        .children(
          `${String(model.colorChanges)}:${String(model.noteChanges)}:${String(model.removals)}:${model.item.color}:${model.item.note}`
        ),
      MarkCard(h, {
        props: { ...h.props, item: model.item },
        onEmit: (event) => event
      })
    )
})

const harnessStatus = Locator.attr("data-role", "harness-status")

describe("MarkCard", () => {
  it.effect("renders the mark structure, image, labels and controls", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(MarkCard, props())
      const mark = Locator.attr("data-slot", "mark")
      const card = Locator.attr("data-slot", "card")
      const header = Locator.attr("data-slot", "card-header")
      const action = Locator.attr("data-slot", "card-action")
      const content = Locator.attr("data-slot", "card-content")
      const heading = HtmlLocator.role("heading", {
        level: 2,
        name: labelsHu.heading
      })
      const trigger = HtmlLocator.role("combobox", { name: labelsHu.color })
      const value = Locator.attr("data-slot", "select-value")
      const dot = Locator.className("review-desk-mark-card-color-dot")
      const remove = HtmlLocator.role("button", { name: labelsHu.remove })
      const preview = Locator.attr("data-slot", "mark-preview")
      const image = Locator.inside(preview, Locator.tag("img"))
      const outline = Locator.inside(
        preview,
        Locator.className("review-desk-mark-card-outline")
      )
      const field = Locator.attr("data-slot", "field")
      const fieldLabel = Locator.attr("data-slot", "field-label")
      const note = HtmlLocator.role("textbox", { name: labelsHu.note })

      scene
        .expect(mark)
        .toHaveAttributes({
          class: "review-desk-mark-card",
          "data-mark-id": "mark-1",
          "data-mark-kind": "area"
        })
        .expect(card)
        .toHaveAttributes({
          class: "review-desk-card review-desk-mark-card-card",
          "data-size": "sm"
        })
        .expect(card)
        .toHaveStyle({ borderInlineStartColor: "var(--mark-blue)" })
        .expect(header)
        .toHaveAttribute(
          "class",
          "review-desk-card-header review-desk-mark-card-header"
        )
        .expect(heading)
        .toHaveAttributes({
          class: "review-desk-mark-card-heading"
        })
        .expect(heading)
        .toHaveText(labelsHu.heading)
        .expect(action)
        .toHaveAttribute(
          "class",
          "review-desk-card-action review-desk-mark-card-action"
        )
        .expect(Locator.className("review-desk-mark-card-color"))
        .toExist()
        .expect(trigger)
        .toHaveAttributes({
          id: "color-mark-1",
          type: "button",
          role: "combobox",
          "aria-haspopup": "listbox",
          "aria-expanded": "false",
          "aria-label": labelsHu.color,
          "data-slot": "select-trigger",
          "data-size": "sm",
          class: "review-desk-select-trigger"
        })
        .expect(dot)
        .toHaveStyle({ backgroundColor: "var(--mark-blue)" })
        .expect(value)
        .toHaveAttributes({
          "data-slot": "select-value",
          class: "review-desk-select-value"
        })
        .expect(value)
        .toHaveText(labelsHu.blue)
        .expect(value)
        .toHaveAttribute("data-placeholder", false)
        .expect(Locator.className("review-desk-select-icon"))
        .toExist()
        .expect(remove)
        .toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "default",
          "aria-label": labelsHu.remove,
          class: "review-desk-button review-desk-mark-card-remove"
        })
        .expect(remove)
        .toBeEnabled()
        .expect(Locator.inside(remove, Locator.tag("svg")))
        .toHaveAttributes({
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.75",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true"
        })
        .expect(content)
        .toHaveAttribute(
          "class",
          "review-desk-card-content review-desk-mark-card-content"
        )
        .expect(preview)
        .toHaveAttribute("class", "review-desk-mark-card-preview")
        .expect(image)
        .toHaveAttributes({
          src: dataUrl,
          alt: labelsHu.image,
          width: "640",
          height: "480",
          class: "review-desk-mark-card-image"
        })
        .expect(outline)
        .toHaveAttribute("aria-hidden", "true")
        .expect(outline)
        .toHaveStyle({
          borderColor: "var(--mark-blue)",
          left: "25%",
          top: "50%",
          width: "50%",
          height: "25%"
        })
        .expect(field)
        .toHaveAttributes({
          role: "group",
          "data-slot": "field",
          "data-orientation": "vertical"
        })
        .expect(field)
        .toHaveAttribute("data-disabled", false)
        .expect(fieldLabel)
        .toHaveAttributes({
          "data-slot": "field-label",
          for: "note-mark-1"
        })
        .expect(fieldLabel)
        .toHaveText(labelsHu.note)
        .expect(note)
        .toHaveAttributes({
          id: "note-mark-1",
          name: "note-mark-1",
          autocomplete: "off",
          "data-slot": "textarea",
          class: "review-desk-textarea review-desk-mark-card-note"
        })
        .expect(note)
        .toHaveValue(initialNote)
        .expect(note)
        .toBeEnabled()

      for (const path of trashPaths) {
        scene.expect(Locator.inside(remove, Locator.attr("d", path))).toExist()
      }
    }))

  it.effect("hides the rectangle outline for a zero side and follows the mark colour", () =>
    Effect.gen(function*() {
      const outline = Locator.className("review-desk-mark-card-outline")
      const scene = yield* HtmlScene.make(MarkCard, props())
      const preview = Locator.attr("data-slot", "mark-preview")

      scene
        .expect(outline)
        .toExist()
        .expect(outline)
        .toHaveStyle({
          borderColor: "var(--mark-blue)",
          left: "25%",
          top: "50%",
          width: "50%",
          height: "25%"
        })
        .props((current) => ({
          ...current,
          item: item({ w: 0 })
        }))
        .expect(outline)
        .toBeAbsent()
        .expect(Locator.inside(preview, Locator.tag("img")))
        .toExist()
        .props((current) => ({
          ...current,
          item: item({ h: 0 })
        }))
        .expect(outline)
        .toBeAbsent()
        .props((current) => ({
          ...current,
          item: item({
            color: "purple",
            x: 0.25,
            y: 0.75,
            w: 0.125,
            h: 0.5
          })
        }))
        .expect(outline)
        .toHaveStyle({
          borderColor: "var(--mark-purple)",
          left: "25%",
          top: "75%",
          width: "12.5%",
          height: "50%"
        })
    }))

  it.effect("reports colour, note and remove intents with the mark id and keeps the values controlled", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(MarkCardHarness, props())
      const trigger = HtmlLocator.role("combobox", { name: labelsHu.color })
      const value = Locator.attr("data-slot", "select-value")
      const group = Locator.attr("data-slot", "select-group")
      const dot = Locator.className("review-desk-mark-card-color-dot")
      const card = Locator.attr("data-slot", "card")
      const outline = Locator.className("review-desk-mark-card-outline")
      const note = HtmlLocator.role("textbox", { name: labelsHu.note })
      const remove = HtmlLocator.role("button", { name: labelsHu.remove })

      yield* play.click(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(group).toHaveText(
        labelsHu.red +
          labelsHu.blue +
          labelsHu.green +
          labelsHu.yellow +
          labelsHu.purple
      )
      const blueOption = HtmlLocator.role("option", { name: labelsHu.blue })
      yield* play.expect(blueOption).toHaveAttributes({
        role: "option",
        "data-slot": "select-item",
        class: "review-desk-select-item",
        "aria-selected": "true"
      })
      yield* play.expect(
        Locator.inside(blueOption, Locator.className("review-desk-select-indicator"))
      ).toExist()
      yield* play.expect(
        Locator.inside(
          blueOption,
          Locator.className("review-desk-mark-card-swatch")
        )
      ).toHaveStyle({ backgroundColor: "var(--mark-blue)" })

      yield* play.click(HtmlLocator.role("option", { name: labelsHu.green }))
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText(labelsHu.green)
      yield* play.expect(dot).toHaveStyle({ backgroundColor: "var(--mark-green)" })
      yield* play.expect(card).toHaveStyle({
        borderInlineStartColor: "var(--mark-green)"
      })
      yield* play.expect(outline).toHaveStyle({
        borderColor: "var(--mark-green)"
      })
      yield* play.expect(harnessStatus).toHaveText(
        `1:0:0:green:${initialNote}`
      )
      expect(play.root.emitted).toStrictEqual([
        MarkCardEvents.RequestedColorChange({ id: "mark-1", color: "green" })
      ])

      const editedNote = "Új megjegyzés"
      yield* play.type(note, editedNote)
      yield* play.expect(note).toHaveValue(editedNote)
      yield* play.expect(harnessStatus).toHaveText(`1:1:0:green:${editedNote}`)
      expect(play.root.emitted).toStrictEqual([
        MarkCardEvents.RequestedColorChange({ id: "mark-1", color: "green" }),
        MarkCardEvents.RequestedNoteChange({
          id: "mark-1",
          note: editedNote
        })
      ])

      yield* play.click(remove)
      yield* play.expect(harnessStatus).toHaveText(`1:1:1:green:${editedNote}`)
      expect(play.root.emitted).toStrictEqual([
        MarkCardEvents.RequestedColorChange({ id: "mark-1", color: "green" }),
        MarkCardEvents.RequestedNoteChange({
          id: "mark-1",
          note: editedNote
        }),
        MarkCardEvents.RequestedRemove({ id: "mark-1" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens the colour select with the keyboard, picks the next colour and closes on Escape", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(MarkCardHarness, props())
      const trigger = HtmlLocator.role("combobox", { name: labelsHu.color })
      const content = Locator.attr("data-slot", "select-content")
      const value = Locator.attr("data-slot", "select-value")
      const blue = HtmlLocator.role("option", { name: labelsHu.blue })
      const green = HtmlLocator.role("option", { name: labelsHu.green })

      yield* play.keydown(trigger, "ArrowDown")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(blue).toHaveAttribute("data-highlighted")
      yield* play.expect(blue).toHaveAttribute("aria-selected", "true")
      yield* play.expect(green).toHaveAttribute("data-highlighted", false)

      yield* play.keydown(content, "ArrowDown")
      yield* play.expect(green).toHaveAttribute("data-highlighted")
      yield* play.keydown(content, "Enter")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText(labelsHu.green)
      yield* play.expect(harnessStatus).toHaveText(
        `1:0:0:green:${initialNote}`
      )
      expect(play.root.emitted).toStrictEqual([
        MarkCardEvents.RequestedColorChange({ id: "mark-1", color: "green" })
      ])

      yield* play.keydown(trigger, "ArrowDown")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(green).toHaveAttribute("data-highlighted")
      yield* play.keydown(content, "Escape")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(value).toHaveText(labelsHu.green)
      expect(play.root.emitted).toStrictEqual([
        MarkCardEvents.RequestedColorChange({ id: "mark-1", color: "green" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("closes an open select and disables every control while sending", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(MarkCardHarness, props())
      const trigger = HtmlLocator.role("combobox", { name: labelsHu.color })
      const field = Locator.attr("data-slot", "field")
      const remove = HtmlLocator.role("button", { name: labelsHu.remove })
      const note = HtmlLocator.role("textbox", { name: labelsHu.note })

      yield* play.click(trigger)
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")

      play.root.setProps(props({ sending: true }))
      yield* play.expect(trigger).toBeDisabled()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(trigger).toHaveAttribute("data-disabled")
      yield* play.expect(field).toHaveAttribute("data-disabled", "true")
      yield* play.expect(remove).toBeDisabled()
      yield* play.expect(remove).toHaveAttribute("data-disabled")
      yield* play.expect(note).toBeDisabled()
      yield* play.expect(note).toHaveAttribute("data-disabled")
      yield* play.expect(harnessStatus).toHaveText(
        `0:0:0:blue:${initialNote}`
      )

      yield* play.expect(trigger).toBeFocused(false)
      yield* play.expect(HtmlLocator.role("listbox")).toBeAbsent()
      yield* play.expect(harnessStatus).toHaveText(
        `0:0:0:blue:${initialNote}`
      )
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the note locked while sending and accepts edits after completion", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(MarkCardHarness, props({ sending: true }))
      const note = HtmlLocator.role("textbox", { name: labelsHu.note })
      yield* play.expect(note).toBeDisabled()
      yield* play.expect(note).toHaveValue(initialNote)
      yield* play.expect(harnessStatus).toHaveText(`0:0:0:blue:${initialNote}`)
      expect(play.root.emitted).toStrictEqual([])

      play.root.setProps(props({ sending: false }))
      yield* play.expect(note).toBeEnabled()
      const edited = "Új megjegyzés"
      yield* play.type(note, edited)
      yield* play.expect(note).toHaveValue(edited)
      expect(play.root.emitted).toStrictEqual([
        MarkCardEvents.RequestedNoteChange({ id: "mark-1", note: edited })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("updates every label when the caller changes language", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(MarkCardHarness, props())
      const heading = HtmlLocator.role("heading", {
        level: 2,
        name: labelsHu.heading
      })
      const trigger = HtmlLocator.role("combobox", { name: labelsHu.color })
      const remove = HtmlLocator.role("button", { name: labelsHu.remove })
      const image = Locator.className("review-desk-mark-card-image")
      const fieldLabel = Locator.attr("data-slot", "field-label")
      const value = Locator.attr("data-slot", "select-value")

      yield* play.expect(heading).toHaveText(labelsHu.heading)
      yield* play.expect(trigger).toHaveAttribute("aria-label", labelsHu.color)
      yield* play.expect(remove).toHaveAttribute("aria-label", labelsHu.remove)
      yield* play.expect(image).toHaveAttribute("alt", labelsHu.image)
      yield* play.expect(fieldLabel).toHaveText(labelsHu.note)
      yield* play.expect(value).toHaveText(labelsHu.blue)

      play.root.setProps(props({ labels: labelsEn }))
      const englishHeading = HtmlLocator.role("heading", {
        level: 2,
        name: labelsEn.heading
      })
      const englishTrigger = HtmlLocator.role("combobox", {
        name: labelsEn.color
      })
      const englishRemove = HtmlLocator.role("button", {
        name: labelsEn.remove
      })

      yield* play.expect(englishHeading).toHaveText(labelsEn.heading)
      yield* play.expect(englishTrigger).toHaveAttribute(
        "aria-label",
        labelsEn.color
      )
      yield* play.expect(englishRemove).toHaveAttribute(
        "aria-label",
        labelsEn.remove
      )
      yield* play.expect(image).toHaveAttribute("alt", labelsEn.image)
      yield* play.expect(fieldLabel).toHaveText(labelsEn.note)
      yield* play.expect(value).toHaveText(labelsEn.blue)

      yield* play.click(englishTrigger)
      yield* play.expect(Locator.attr("data-slot", "select-group")).toHaveText(
        labelsEn.red +
          labelsEn.blue +
          labelsEn.green +
          labelsEn.yellow +
          labelsEn.purple
      )
      yield* play.keydown(
        Locator.attr("data-slot", "select-content"),
        "Escape"
      )
      yield* play.expect(englishTrigger).toHaveAttribute(
        "aria-expanded",
        "false"
      )
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})

describe("isMarkCardColor", () => {
  it.effect("accepts the five mark colours and rejects every other value", () =>
    Effect.sync(() => {
      const accepted: ReadonlyArray<unknown> = [
        "red",
        "blue",
        "green",
        "yellow",
        "purple"
      ]
      for (const color of accepted) {
        expect(isMarkCardColor(color)).toBe(true)
      }
      const rejected: ReadonlyArray<unknown> = [
        null,
        undefined,
        "",
        "red ",
        "Pink",
        "pink",
        "RED",
        0,
        1,
        true,
        false,
        {},
        [],
        ["red"]
      ]
      for (const value of rejected) {
        expect(isMarkCardColor(value)).toBe(false)
      }
    }))
})
