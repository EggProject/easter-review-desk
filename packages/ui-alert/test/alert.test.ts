import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Alert, AlertAction, AlertDescription, AlertStatusIcon, AlertTitle } from "../src/alert.ts"

const variants = ["default", "danger", "warning", "destructive"] as const

const Notice = Html.component({
  name: "Notice",
  props: Schema.Struct({ variant: Schema.Literals(variants) }),
  model: Schema.Boolean,
  message: Schema.Literal("Dismiss"),
}).make({
  init: () => true,
  update: () => false,
  view: (h, visible) => h.div(
    visible && Alert(h, h.props.variant === "default" ? undefined : h.props.variant).children(
      AlertStatusIcon(h, h.props.variant === "default" ? "success" : "error"),
      AlertTitle(h).children("Offline"),
      AlertDescription(h).children("Save later"),
      AlertAction(h).children(h.button.on("click", "Dismiss").children("Dismiss")),
    ),
  ),
})

for (const variant of variants) {
  it.effect("announces and dismisses a " + variant + " alert", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Notice, { variant })
      scene.expect(Locator.tag("svg")).toHaveAttribute("aria-hidden", "true")
      if (variant === "default") {
        scene.expect(Locator.tag("path")).toHaveAttribute("d", "m16 9-5.5 5.5L8 12")
        scene.expect(Locator.tag("line")).toBeAbsent()
      } else {
        scene.expect(Locator.attr("x2", "12.01")).toHaveAttribute("y2", "16")
        scene.expect(Locator.attr("x2", "12")).toHaveAttribute("y1", "8")
        scene.expect(Locator.tag("path")).toBeAbsent()
      }
      scene
        .expect(HtmlLocator.role("alert")).toHaveAttributes({ "data-variant": variant })
        .expect(Locator.attr("data-slot", "alert-title")).toHaveText("Offline")
        .expect(Locator.attr("data-slot", "alert-description")).toHaveText("Save later")
        .click(HtmlLocator.role("button", { name: "Dismiss" }))
        .expect(HtmlLocator.role("alert")).toBeAbsent()
    }))
}
