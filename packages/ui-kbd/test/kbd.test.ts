import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Kbd, KbdGroup } from "../src/kbd.ts"

const ShortcutHints = Html.component({
  name: "ShortcutHints",
  props: Schema.Struct({
    modifier: Schema.NonEmptyString,
    key: Schema.NonEmptyString,
    label: Schema.NonEmptyString
  }),
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      KbdGroup(h).attr("aria-label", "Shortcut").children(
        Kbd(h).children(h.props.modifier),
        h.span("+"),
        Kbd(h).attr("data-icon", "inline-end").children(h.props.key)
      ),
      Kbd(h).class("caller-key").children(h.props.label),
      Kbd(h).class("combo").children(
        h.props.modifier,
        "+",
        h.props.key
      )
    )
})

describe("Kbd", () => {
  it.effect("renders external content in a single key hint", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ShortcutHints, {
        modifier: "Ctrl",
        key: "K",
        label: "Enter"
      })
      const hint = Locator.text("Enter")

      scene
        .expect(hint)
        .toHaveAttributes({
          class: "review-desk-kbd caller-key",
          "data-slot": "kbd"
        })
        .expect(hint)
        .toHaveText("Enter")
        .props((props) => ({ ...props, label: "Belépés" }))
        .expect(Locator.text("Belépés"))
        .toHaveAttributes({
          class: "review-desk-kbd caller-key",
          "data-slot": "kbd"
        })
    }))

  it.effect("renders a key group with nested key hints and extra nodes", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ShortcutHints, {
        modifier: "Ctrl",
        key: "K",
        label: "Enter"
      })
      const group = Locator.attr("data-slot", "kbd-group")

      scene
        .expect(group)
        .toHaveAttributes({
          class: "review-desk-kbd-group",
          "data-slot": "kbd-group",
          "aria-label": "Shortcut"
        })
        .expect(group)
        .toHaveText("Ctrl+K")
        .expect(Locator.inside(group, Locator.className("review-desk-kbd")))
        .toHaveCount(2)
        .expect(Locator.inside(group, Locator.text("Ctrl")))
        .toExist()
        .expect(Locator.inside(group, Locator.attr("data-icon", "inline-end")))
        .toHaveAttributes({
          class: "review-desk-kbd",
          "data-slot": "kbd"
        })
        .expect(Locator.inside(group, Locator.attr("data-icon", "inline-end")))
        .toHaveText("K")
    }))

  it.effect("accepts several content nodes and keeps the key semantics", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ShortcutHints, {
        modifier: "Shift",
        key: "Enter",
        label: "Belépés"
      })
      const combo = Locator.attr("class", "review-desk-kbd combo")

      scene
        .expect(combo)
        .toHaveAttributes({
          class: "review-desk-kbd combo",
          "data-slot": "kbd"
        })
        .expect(combo)
        .toHaveText("Shift+Enter")
        .expect(combo)
        .toHaveAttribute("role", false)
        .expect(combo)
        .toHaveAttribute("tabindex", false)
        .expect(HtmlLocator.role("button")).toBeAbsent()
    }))
})
