import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { ReviewDeskLogo } from "../src/review-desk-logo.ts"

const images = { logo: "/light.svg", inverseLogo: "/dark.svg", mark: "/mark.svg" }
const Logo = Html.component({
  name: "Logo",
  props: Schema.Struct({ variant: Schema.Literals(["mark", "wordmark"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: () => null,
  view: h => ReviewDeskLogo(h, { images, variant: h.props.variant }).class("brand"),
})

it.effect("displays the square mark without a second copy or a spoken name", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Logo, { variant: "mark" })
    scene.expect(Locator.className("brand")).toHaveAttributes({ "aria-hidden": "true", viewBox: "0 0 128 128" })
      .expect(Locator.attr("href", images.mark)).toHaveAttributes({ width: "100%", height: "100%" })
      .expect(Locator.attr("href", images.logo)).toHaveCount(0)
      .expect(Locator.attr("href", images.inverseLogo)).toHaveCount(0)
  }))

it.effect("exposes both wordmarks to the mode stylesheet at the original aspect ratio", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Logo, { variant: "wordmark" })
    scene.expect(Locator.className("brand")).toHaveAttributes({ "aria-hidden": "true", viewBox: "0 0 538 128" })
      .expect(Locator.className("review-desk-logo-normal")).toHaveAttribute("href", images.logo)
      .expect(Locator.className("review-desk-logo-inverse")).toHaveAttribute("href", images.inverseLogo)
      .expect(Locator.attr("href", images.mark)).toHaveCount(0)
  }))
