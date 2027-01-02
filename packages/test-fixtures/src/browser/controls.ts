import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { resolvePreference } from "@easter-review-desk/http-contract/preferences/resolve"
import { createTranslations, defaultLanguage } from "@easter-review-desk/i18n/runtime"
import { DeskDialog } from "@easter-review-desk/ui-dialog/dialog"
import { Effect, Fiber, Layer, Schema } from "effect"
import { BrowserHost } from "effect/ui/html"
import { marksExample } from "./review-marks.ts"
import { reviewExample } from "./review-frame.ts"
import { imageExample } from "./review-images.ts"
import { batchExample } from "./review-batches.ts"
import { ComplexControls } from "./complex-controls.ts"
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

export async function complexLabels(language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  return {
    labels: exampleLabels(translate),
    media: {
      language,
      recording: translate("video.recording"),
      timeline: translate("video.timeline"),
      shortcuts: {
        title: translate("video.keys"),
        close: translate("ui.close"),
        playPause: translate("video.playPause"),
        seekShort: translate("video.seek", { count: 5, seconds: 5 }),
        seekLong: translate("video.seek", { count: 10, seconds: 10 }),
        frame: translate("video.frame"),
        seekPercent: translate("video.percent"),
        seekEnds: translate("video.ends"),
        volume: translate("video.volume"),
        mute: translate("video.mute"),
        speed: translate("video.speed"),
        fullscreen: translate("video.fullscreen"),
      },
    },
  }
}

export async function mountControls(language: Language, images?: ExampleImages | "complex" | "marks" | "review" | "images" | "batches") {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing application root")
  const onEscape = new URLSearchParams(location.search).get("onEscape")
  const application = images === "marks" ? await marksExample(language, root)
    : images === "review" ? await reviewExample(language, root)
    : images === "images" ? await imageExample(language, root)
    : images === "batches" ? await batchExample(language, root)
    : images === "complex"
    ? BrowserHost.mount(ComplexControls, await complexLabels(language), root)
    : images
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
