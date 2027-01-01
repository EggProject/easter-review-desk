import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Badge } from "../src/badge.ts"

const Examples = Html.component({
  name: "Badges",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: () => null,
  view: h => h.div(
    Badge(h).children("Default"),
    Badge(h, "secondary").children("Secondary"),
    Badge(h, "destructive").children("Destructive"),
    Badge(h, "outline").children("Outline"),
    Badge(h, "ghost").children("Ghost"),
    Badge(h, "link", "#review").children("Review"),
  ),
})

it.effect("keeps all six variants and makes only the badge with a destination a link", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Examples, {})
    scene.expect(Locator.attr("data-slot", "badge")).toHaveCount(6)
    for (const label of ["Default", "Secondary", "Destructive", "Outline", "Ghost"]) {
      scene.expect(Locator.attr("data-variant", label.toLowerCase())).toHaveText(label)
    }
    scene.expect(HtmlLocator.role("link")).toHaveCount(1)
      .expect(HtmlLocator.role("link", { name: "Review" })).toHaveAttribute("href", "#review")
      .expect(Locator.attr("data-variant", "link")).toHaveText("Review")
  }))
