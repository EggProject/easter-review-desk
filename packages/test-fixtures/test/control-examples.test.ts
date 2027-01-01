import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { ControlExamples } from "../src/browser/control-examples.ts"
import { exampleLabels } from "../src/browser/control-labels.ts"
import { ExampleProps } from "../src/browser/control-samples.ts"

const images = { logo: "/light.svg", inverseLogo: "/dark.svg", mark: "/mark.svg" }

for (const language of ["hu", "en"] as const) {
  it.effect("connects the translated examples and their local state in " + language, () =>
    Effect.gen(function* () {
      const translations = yield* Effect.promise(() => createTranslations(language))
      const labels = exampleLabels(translations.getFixedT(language, "web"))
      const props = Schema.decodeUnknownSync(ExampleProps)({ labels, images })
      const play = yield* HtmlPlay.make(ControlExamples, props)
      yield* play.expect(HtmlLocator.role("navigation", { name: labels.breadcrumb })).toExist()
      yield* play.expect(Locator.attr("data-example", "decision-text")).toHaveText(labels.comment)
      yield* play.expect(HtmlLocator.role("status", { name: labels.loading })).toExist()
      yield* play.expect(HtmlLocator.role("textbox", { name: labels.email })).toHaveAttribute("type", "email")
      const checkbox = HtmlLocator.role("checkbox", { name: labels.all })
      yield* play.click(checkbox)
      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "true")
      const slider = HtmlLocator.role("slider", { name: labels.current })
      yield* play.keydown(slider, "PageUp")
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "40")
      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "true")
      yield* play.click(HtmlLocator.role("button", { name: labels.decisions }))
      yield* play.expect(HtmlLocator.role("group")).toExist()
      yield* play.keydown(HtmlLocator.role("menuitem", { name: labels.accept }), "Escape")
      yield* play.expect(HtmlLocator.role("menu")).toBeAbsent()
      const sheet = HtmlLocator.role("button", { name: labels.sidebar })
      yield* play.click(sheet)
      yield* play.expect(HtmlLocator.role("dialog", { name: labels.inbox })).toExist()
      yield* play.click(HtmlLocator.role("button", { name: labels.close }))
      yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent()
      yield* play.expect(slider).toHaveAttribute("aria-valuenow", "40")
      expect(Schema.is(ExampleProps)({ labels: { ...labels, loading: "" }, images })).toBe(false)
      expect(Schema.is(ExampleProps)({ labels, images: { ...images, mark: "" } })).toBe(false)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
}
