import { describe, it } from "@effect/vitest"
import type { Side, Shot } from "@easter-review-desk/domain-schemas/media"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { ImageWarnings } from "../src/image-warnings.ts"

const shot = (
  id: string,
  width: number,
  measuredWidth: number
): Shot => ({
  id,
  src: "https://example.test/shots/" + id + ".png",
  width,
  measuredWidth,
  height: 800,
  capturedAt: "2027-01-01T00:00:00.000Z",
  commit: "abc1234"
})

const side = (
  id: "a" | "b",
  label: string,
  shots: ReadonlyArray<Shot>
): Side => ({ id, label, shots })

const implementation = side("a", "Megvalósítás", [
  shot("impl-390", 390, 400),
  shot("impl-768", 768, 800)
])

const design = side("b", "Terv", [
  shot("design-390", 390, 390),
  shot("design-768", 768, 760)
])

const wideOnly = side("a", "Megvalósítás", [shot("wide-768", 768, 800)])

const nearMatch = side("a", "Megvalósítás", [shot("near-390", 390, 391)])

const SCENARIOS = {
  implementation390: { sides: [implementation, design], width: 390 },
  implementation768: { sides: [implementation, design], width: 768 },
  designOnly390: { sides: [design], width: 390 },
  missing: { sides: [wideOnly], width: 390 },
  empty: { sides: [], width: 390 },
  nearMatch: { sides: [nearMatch], width: 390 }
} as const satisfies Record<string, {
  readonly sides: ReadonlyArray<Side>
  readonly width: number
}>

type Scenario = keyof typeof SCENARIOS

const Harness = Html.component({
  name: "ImageWarningsHarness",
  props: Schema.Struct({
    scenario: Schema.Literals([
      "implementation390",
      "implementation768",
      "designOnly390",
      "missing",
      "empty",
      "nearMatch"
    ]),
    title: Schema.optional(Schema.NonEmptyString)
  }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const scenario: Scenario = h.props.scenario
    const selected = SCENARIOS[scenario]
    return h.div.children(
      ImageWarnings(h, {
        sides: selected.sides,
        width: selected.width,
        labels: {
          widthMismatch: h.props.title ?? "Szélesség eltér"
        },
        formatMeasured: (sideValue, shotValue) => {
          if (shotValue.width === shotValue.measuredWidth) {
            throw new Error(
              "ImageWarnings must not format a shot whose widths match"
            )
          }
          return [
            sideValue.id,
            sideValue.label,
            shotValue.id,
            String(shotValue.width),
            String(shotValue.measuredWidth)
          ].join("|")
        }
      })
    )
  }
})

const rootLocator = Locator.testId("image-warnings")
const sideLocator = Locator.className("review-desk-image-warnings-side")
const alertLocator = Locator.testId("image-width-warning")
const titleLocator = Locator.attr("data-slot", "alert-title")
const descriptionLocator = Locator.attr("data-slot", "alert-description")

describe("ImageWarnings", () => {
  it.effect("shows the warning for a mismatched shot and keeps the container of a matching side", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        scenario: "implementation390"
      })
      const description = "a|Megvalósítás|impl-390|390|400"

      scene
        .expect(rootLocator).toHaveAttributes({
          class: "review-desk-image-warnings",
          "data-testid": "image-warnings"
        })
        .expect(sideLocator).toHaveCount(2)
        .expect(alertLocator).toHaveCount(1)
        .expect(alertLocator).toHaveAttributes({
          class: "review-desk-alert",
          role: "alert",
          "data-slot": "alert",
          "data-variant": "warning",
          "data-testid": "image-width-warning"
        })
        .expect(HtmlLocator.role("alert")).toHaveText(
          "Szélesség eltér" + description
        )
        .expect(titleLocator).toHaveAttributes({
          class: "review-desk-alert-title",
          "data-slot": "alert-title"
        })
        .expect(titleLocator).toHaveText("Szélesség eltér")
        .expect(descriptionLocator).toHaveAttributes({
          class: "review-desk-alert-description",
          "data-slot": "alert-description"
        })
        .expect(descriptionLocator).toHaveText(description)
        .expect(Locator.tag("svg")).toHaveAttributes({
          class:
            "lucide lucide-triangle-exclamation-point lucide-alert-triangle lucide-triangle-alert",
          xmlns: "http://www.w3.org/2000/svg",
          width: "24",
          height: "24",
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true"
        })
        .expect(Locator.inside(alertLocator, Locator.tag("path")))
        .toHaveCount(3)
        .expect(
          Locator.attr(
            "d",
            "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"
          )
        ).toExist()
        .expect(Locator.attr("d", "M12 9v4")).toExist()
        .expect(Locator.attr("d", "M12 17h.01")).toExist()
    }))

  it.effect("shows one warning per mismatched side at the selected width", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        scenario: "implementation768"
      })
      const first = "a|Megvalósítás|impl-768|768|800"
      const second = "b|Terv|design-768|768|760"

      scene
        .expect(sideLocator).toHaveCount(2)
        .expect(alertLocator).toHaveCount(2)
        .expect(titleLocator).toHaveCount(2)
        .expect(Locator.text("Szélesség eltér")).toHaveCount(2)
        .expect(descriptionLocator).toHaveCount(2)
        .expect(Locator.text(first)).toHaveText(first)
        .expect(Locator.text(second)).toHaveText(second)
    }))

  it.effect("renders no warning for matching widths and skips sides without a shot", () =>
    Effect.gen(function*() {
      const matched = yield* HtmlScene.make(Harness, {
        scenario: "designOnly390"
      })

      matched
        .expect(rootLocator).toExist()
        .expect(rootLocator).toHaveText("")
        .expect(sideLocator).toHaveCount(1)
        .expect(alertLocator).toHaveCount(0)
        .expect(HtmlLocator.role("alert")).toBeAbsent()

      const missing = yield* HtmlScene.make(Harness, {
        scenario: "missing"
      })

      missing
        .expect(rootLocator).toExist()
        .expect(rootLocator).toHaveText("")
        .expect(sideLocator).toHaveCount(0)
        .expect(alertLocator).toHaveCount(0)

      const empty = yield* HtmlScene.make(Harness, { scenario: "empty" })

      empty
        .expect(rootLocator).toExist()
        .expect(rootLocator).toHaveText("")
        .expect(sideLocator).toHaveCount(0)
        .expect(alertLocator).toHaveCount(0)
    }))

  it.effect("reports a one pixel difference with the caller's title", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Harness, {
        scenario: "nearMatch",
        title: "Width differs"
      })
      const description = "a|Megvalósítás|near-390|390|391"

      scene
        .expect(sideLocator).toHaveCount(1)
        .expect(alertLocator).toHaveCount(1)
        .expect(titleLocator).toHaveText("Width differs")
        .expect(descriptionLocator).toHaveText(description)
        .expect(HtmlLocator.role("alert")).toHaveText(
          "Width differs" + description
        )
    }))
})
