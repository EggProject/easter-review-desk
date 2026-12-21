import { config } from "../config/settings.ts"
import { defineBackground } from "wxt/utils/define-background"
import { createBackgroundHandler } from "../capture/background.ts"
import { createLiveCaptureHandler } from "../live/capture/background.ts"

const liveContentId = "review-desk-live-content"

// WXT builds entrypoints/live-content.ts as an unlisted script, so the worker
// registers it as the content script of live pages.
async function registerLiveContent() {
  const scripts = await chrome.scripting.getRegisteredContentScripts()
  const current = scripts.find((script) => script.id === liveContentId)
  const registration = {
    id: liveContentId,
    matches: [...config.matches],
    js: [config.liveScript],
    runAt: config.runAt,
    persistAcrossSessions: config.persistAcrossSessions,
  }
  if (!current) {
    await chrome.scripting.registerContentScripts([registration])
  } else if (
    current.runAt !== registration.runAt ||
    current.persistAcrossSessions !== registration.persistAcrossSessions ||
    current.js?.length !== 1 || current.js[0] !== config.liveScript ||
    current.matches?.length !== registration.matches.length ||
    !registration.matches.every((match) => current.matches?.includes(match))
  ) {
    await chrome.scripting.updateContentScripts([registration])
  }
}

export function isInstallEvent(event: Event): event is Event & { waitUntil(ready: Promise<void>): void } {
  return "waitUntil" in event && typeof event.waitUntil === "function"
}

export default defineBackground(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: config.openPanelOnActionClick })
  const scriptsReady = registerLiveContent()
  globalThis.addEventListener("install", (event) => {
    if (isInstallEvent(event)) event.waitUntil(scriptsReady)
  }, { once: true })
  const handleCapture = createBackgroundHandler(chrome, chrome.storage[config.storageArea])
  const handleLiveCapture = createLiveCaptureHandler(chrome)
  chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    const reply = handleCapture(message, sender) ?? handleLiveCapture(message, sender)
    if (reply) {
      void reply.then(respond)
      return true
    }
  })
})
