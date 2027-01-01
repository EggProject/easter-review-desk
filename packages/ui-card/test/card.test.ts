import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "../src/card.ts"

const Review = Html.component({
  name: "ReviewCard",
  props: Schema.Struct({ compact: Schema.Boolean }),
  model: Schema.Boolean,
  message: Schema.Literal("Reviewed"),
}).make({
  init: () => false,
  update: () => true,
  view: (h, reviewed) => Card(h, h.props.compact ? "sm" : undefined).children(
    CardHeader(h).children(
      CardTitle(h).children("Review"),
      CardDescription(h).children("Page details"),
      CardAction(h).children(h.button.on("click", "Reviewed").children("Accept")),
    ),
    CardContent(h).children("Page one"),
    CardFooter(h).children(reviewed ? "Accepted" : "Pending"),
  ),
})

for (const compact of [false, true]) {
  it.effect("keeps the parent action and footer in the " + (compact ? "small" : "default") + " card", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Review, { compact })
      scene
        .expect(Locator.attr("data-slot", "card")).toHaveAttributes({ "data-size": compact ? "sm" : "default" })
        .expect(Locator.attr("data-slot", "card-title")).toHaveText("Review")
        .expect(Locator.attr("data-slot", "card-description")).toHaveText("Page details")
        .expect(Locator.attr("data-slot", "card-content")).toHaveText("Page one")
        .expect(Locator.attr("data-slot", "card-footer")).toHaveText("Pending")
        .click(HtmlLocator.role("button", { name: "Accept" }))
        .expect(Locator.attr("data-slot", "card-footer")).toHaveText("Accepted")
    }))
}
