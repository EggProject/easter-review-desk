import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { OptionsImages } from "@easter-review-desk/extension-options/options"
import { Effect, Fiber, Layer } from "effect"
import { BrowserHost } from "effect/ui/html"
import { CheckConnection } from "./extension-connection.ts"
import { ConnectionExample } from "./extension-options.ts"
import { connectionLabels } from "./extension-screens-labels.ts"
import { PanelExample, panelSample } from "./extension-panel.ts"
import { accountName } from "./extension-screens-samples.ts"
import { OpenSettingsPage, type SettingsPage, settingsPageLayer } from "./extension-settings.ts"

export { settingsPageLayer }

export async function mountExtensionScreen(
  screen: "panel" | "connection", language: Language, images: OptionsImages, protocols: readonly string[],
  settingsPage: Layer.Layer<SettingsPage>,
) {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing extension root")
  document.documentElement.lang = language
  const application = screen === "panel"
    ? BrowserHost.mount(PanelExample, await panelSample(language, images), root)
      .pipe(Layer.provide(OpenSettingsPage.layer.pipe(Layer.provide(settingsPage))))
    : BrowserHost.mount(ConnectionExample, {
      ...await connectionLabels(language), account: accountName, images, protocols,
    }, root).pipe(Layer.provide(CheckConnection.local))
  const running = Effect.runFork(Layer.launch(application))
  window.addEventListener("pagehide", () => { Effect.runFork(Fiber.interrupt(running)) }, { once: true })
}
