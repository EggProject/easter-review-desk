import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { DirectionProvider } from "../src/direction.ts"

const DirectionHarness = Html.component({
  name: "DirectionHarness",
  props: Schema.Struct({
    direction: Schema.optional(Schema.Literals(["ltr", "rtl"])),
    nested: Schema.optional(Schema.Literals(["ltr", "rtl"])),
    label: Schema.String
  }),
  model: Schema.Struct({ pressed: Schema.Boolean }),
  message: Schema.Literal("Pressed")
}).make({
  init: () => ({ pressed: false }),
  update: ($) => $.evolve({ pressed: true }),
  view: (h, model) =>
    DirectionProvider(h, {
      key: "outer",
      direction: h.props.direction,
      view: (direction) =>
        h.section.attr("data-direction", direction).children(
          h.props.nested === undefined
            ? undefined
            : DirectionProvider(h, {
              key: "inner",
              direction: h.props.nested,
              view: (nested) =>
                h.div
                  .attr("data-inner-direction", nested)
                  .children("Nested region")
            }),
          h.button.on("click", "Pressed").children(h.props.label),
          h.p.attr("role", "status").children(
            model.pressed ? "Pressed" : "Waiting"
          )
        )
    })
})

describe("DirectionProvider", () => {
  it.effect("defaults to left to right and forwards child actions", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DirectionHarness, { label: "Save" })

      scene
        .expect(Locator.className("review-desk-direction")).toHaveCount(1)
        .expect(Locator.attr("data-slot", "direction-provider")).toHaveAttribute(
          "dir",
          "ltr"
        )
        .expect(Locator.attr("data-direction", "ltr")).toExist()
        .expect(Locator.attr("data-inner-direction")).toBeAbsent()
        .click(HtmlLocator.role("button", { name: "Save" }))
        .expect(Locator.attr("role", "status")).toHaveText("Pressed")
    }))

  it.effect("keeps nested directions independent", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(DirectionHarness, {
        direction: "rtl",
        nested: "ltr",
        label: "Next"
      })

      scene
        .expect(Locator.attr("data-direction", "rtl")).toExist()
        .expect(Locator.attr("data-inner-direction", "ltr")).toExist()
        .expect(
          Locator.attr("data-direction", "rtl").pipe(
            Locator.inside(Locator.attr("dir", "rtl"))
          )
        ).toExist()
        .expect(
          Locator.attr("dir", "ltr").pipe(
            Locator.inside(Locator.attr("data-direction", "rtl"))
          )
        ).toHaveAttribute("data-slot", "direction-provider")
        .expect(Locator.attr("dir", "rtl")).toHaveCount(1)
        .expect(Locator.attr("dir", "ltr")).toHaveCount(1)
        .expect(Locator.className("review-desk-direction")).toHaveCount(2)
    }))
})
