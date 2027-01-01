import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { ScrollArea } from "../src/scroll-area.ts"

const ScrollHarness = Html.component({
  name: "ScrollHarness",
  props: Schema.Struct({
    orientation: Schema.optional(
      Schema.Literals(["vertical", "horizontal", "both"])
    ),
    threshold: Schema.optional(Schema.Number)
  }),
  model: Schema.Struct({ pressed: Schema.Boolean }),
  message: Schema.Literal("Pressed")
}).make({
  init: () => ({ pressed: false }),
  update: ($) => $.evolve({ pressed: true }),
  view: (h, model) =>
    ScrollArea(h, {
      class: "panel",
      orientation: h.props.orientation,
      props: h.props.threshold === undefined
        ? {}
        : { overflowEdgeThreshold: h.props.threshold },
      children: [
        h.p("First item"),
        h.p("Second item"),
        h.button.on("click", "Pressed").children("Reveal"),
        h.span.attr("role", "status").children(
          model.pressed ? "Pressed" : "Waiting"
        )
      ]
    })
})

const bars = Locator.attr("data-slot", "scroll-area-scrollbar")
const thumbs = Locator.attr("data-slot", "scroll-area-thumb")

describe("ScrollArea", () => {
  it.effect("renders the content, viewport and default vertical bar", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ScrollHarness, {})

      scene
        .expect(Locator.attr("data-slot", "scroll-area")).toHaveAttributes({
          class: "review-desk-scroll-area panel",
          role: "presentation"
        })
        .expect(Locator.attr("data-slot", "scroll-area-viewport"))
        .toHaveAttributes({
          class: "review-desk-scroll-area-viewport",
          tabindex: "-1"
        })
        .expect(Locator.attr("data-slot", "scroll-area-content"))
        .toHaveAttributes({
          class: "review-desk-scroll-area-content",
          role: "presentation"
        })
        .expect(Locator.attr("data-slot", "scroll-area-content")).toHaveText(
          "First itemSecond itemRevealWaiting"
        )
        .expect(bars).toHaveCount(1)
        .expect(
          Locator.and(bars, Locator.attr("data-orientation", "vertical"))
        ).toHaveAttribute("class", "review-desk-scroll-area-scrollbar")
        .expect(thumbs).toHaveCount(1)
        .expect(
          Locator.and(thumbs, Locator.attr("data-orientation", "vertical"))
        ).toHaveAttribute("class", "review-desk-scroll-area-thumb")
        .click(HtmlLocator.role("button", { name: "Reveal" }))
        .expect(Locator.attr("role", "status")).toHaveText("Pressed")
    }))

  it.effect("keeps the horizontal bar variant with kit props", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ScrollHarness, {
        orientation: "horizontal",
        threshold: 4
      })

      scene
        .expect(bars).toHaveCount(1)
        .expect(
          Locator.and(bars, Locator.attr("data-orientation", "horizontal"))
        ).toExist()
        .expect(
          Locator.and(thumbs, Locator.attr("data-orientation", "horizontal"))
        ).toExist()
    }))

  it.effect("renders both scrollbar axes", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(ScrollHarness, {
        orientation: "both"
      })

      scene
        .expect(bars).toHaveCount(2)
        .expect(
          Locator.and(bars, Locator.attr("data-orientation", "vertical"))
        ).toHaveCount(1)
        .expect(
          Locator.and(bars, Locator.attr("data-orientation", "horizontal"))
        ).toHaveCount(1)
        .expect(thumbs).toHaveCount(2)
    }))
})
