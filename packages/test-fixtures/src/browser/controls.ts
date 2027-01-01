import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { resolvePreference } from "@easter-review-desk/http-contract/preferences/resolve"
import { createTranslations, defaultLanguage } from "@easter-review-desk/i18n/runtime"
import { DeskDialog } from "@easter-review-desk/ui-dialog/dialog"
import { Effect, Fiber, Layer, Schema } from "effect"
import { BrowserHost } from "effect/ui/html"
import { ControlExamples, type ExampleImages } from "./control-examples.ts"
import { exampleLabels } from "./control-labels.ts"

export function controlLanguage(account: unknown, cached: unknown) {
  return resolvePreference(account, cached, Schema.is(Language), defaultLanguage)
}

export async function controlLabels(language: Language) {
  const translations = await createTranslations(language)
  const translate = translations.getFixedT(language, "web")
  return {
    trigger: translate("editors.batch.ok"),
    title: translate("editors.batch.clearComment"),
    description: translate("editors.batch.clearHint"),
    cancel: translate("editors.cancel"),
    confirm: translate("editors.batch.confirmDelete"),
  }
}

export async function mountControls(language: Language, images?: ExampleImages) {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing application root")
  const onEscape = new URLSearchParams(location.search).get("onEscape")
  const application = images
    ? BrowserHost.mount(ControlExamples, {
      images,
      ...(onEscape === "refuse" || onEscape === "target" || onEscape === "none" ? { onEscape } : {}),
      labels: exampleLabels((await createTranslations(language)).getFixedT(language, "web")),
    }, root)
    : BrowserHost.mount(DeskDialog, await controlLabels(language), root)
  document.documentElement.lang = language
  const running = Effect.runFork(Layer.launch(application))
  window.addEventListener("pagehide", () => { Effect.runFork(Fiber.interrupt(running)) }, { once: true })
}
