import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { PixelWidth } from "../src/pixel-width.ts"

let parts: ReadonlyArray<View.Text> = []

const Harness = Html.component({
  name: "PixelWidthHarness",
  props: Schema.Struct({ text: Schema.String }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: () => null,
  view: (h) => {
    parts = PixelWidth(h, h.props.text)
    return h.p.class("width").children(parts)
  }
})

const page = Locator.tag("p")

describe("PixelWidth", () => {
  it.effect("keeps the localized number and unit as separate text nodes without an element", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, { text: "390 px" })

      expect(parts).toHaveLength(2)
      expect(parts[0]?._tag).toBe("Text")
      expect(parts[1]?._tag).toBe("Text")
      expect(parts[0]?.text).toBe("390")
      expect(parts[1]?.text).toBe(" px")
      scene.expect(page).toHaveText("390 px")
    }))

  it.effect("renders the text into the caller's element without adding an element", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, { text: "390 px" })
      const rendered = play.root.get(page)
      const children = rendered.children ?? []

      expect(children.every((child) => child.tag === undefined)).toBe(true)
      expect(children.map((child) => child.text ?? "")).toStrictEqual(["390 px"])
      yield* play.expect(page).toHaveText("390 px")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps text without a trailing pixel unit as one text node", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, { text: "120" })

      expect(parts).toHaveLength(1)
      expect(parts[0]?._tag).toBe("Text")
      expect(parts[0]?.text).toBe("120")
      scene.expect(page).toHaveText("120")

      const extended = yield* HtmlScene.make(Harness, { text: "12 px extra" })

      expect(parts).toHaveLength(1)
      expect(parts[0]?.text).toBe("12 px extra")
      extended.expect(page).toHaveText("12 px extra")
    }))

  it.effect("splits only the trailing space and unit and emits no node for empty text", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, { text: " px" })

      expect(parts).toHaveLength(1)
      expect(parts[0]?.text).toBe(" px")
      scene.expect(page).toHaveText("px")

      const empty = yield* HtmlScene.make(Harness, { text: "" })

      expect(parts).toHaveLength(0)
      empty.expect(page).toHaveText("")
    }))
})
