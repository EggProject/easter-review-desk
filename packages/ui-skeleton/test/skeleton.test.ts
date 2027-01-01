import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Skeleton } from "../src/skeleton.ts"

const Loading = Html.component({
  name: "Loading",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: () => null,
  view: h => Skeleton(h).class("row"),
})

it.effect("retains the parent sizing class without adding placeholder text", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Loading, {})
    scene.expect(Locator.attr("data-slot", "skeleton")).toHaveText("")
      .expect(Locator.className("row")).toHaveAttribute("class", "review-desk-skeleton row")
  }))
