import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Spinner } from "../src/spinner.ts"

const Busy = Html.component({
  name: "Busy",
  props: Schema.Struct({ label: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: () => null,
  view: h => Spinner(h, h.props.label),
})

it.effect("names the loading status in the current language and draws one original arc", () =>
  Effect.gen(function* () {
    for (const label of ["Betöltés", "Loading"]) {
      const scene = yield* HtmlScene.make(Busy, { label })
      scene.expect(HtmlLocator.role("status", { name: label })).toHaveAttribute("viewBox", "0 0 24 24")
        .expect(Locator.attr("d", "M21 12a9 9 0 1 1-6.219-8.56")).toHaveCount(1)
    }
  }))
