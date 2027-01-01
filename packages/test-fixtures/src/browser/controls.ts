import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { resolvePreference } from "@easter-review-desk/http-contract/preferences/resolve"
import { createTranslations, defaultLanguage } from "@easter-review-desk/i18n/runtime"
import { DeskDialog } from "@easter-review-desk/ui-dialog/dialog"
import { Effect, Fiber, Layer, Schema } from "effect"
import { BrowserHost } from "effect/ui/html"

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

export async function mountControls(language: Language) {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing application root")
  const labels = await controlLabels(language)
  document.documentElement.lang = language
  const application = BrowserHost.mount(DeskDialog, labels, root)
  const running = Effect.runFork(Layer.launch(application))
  window.addEventListener("pagehide", () => { Effect.runFork(Fiber.interrupt(running)) }, { once: true })
}
