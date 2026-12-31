import type { ExtensionSettings } from "@easter-review-desk/extension-sign-in/settings"
import { createBackgroundHandler } from "@easter-review-desk/page-capture/background"
import { createLiveCaptureHandler } from "@easter-review-desk/page-capture/live-background"
import { restrictedPage } from "./live/capture/page-access.ts"

const liveContentId = "review-desk-live-content"

// WXT builds entrypoints/live-content.ts as an unlisted script, so the worker
// registers it as the content script of live pages.
async function registerLiveContent(config: ExtensionSettings) {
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

export function isInstallEvent(event: unknown): event is { waitUntil(ready: Promise<void>): void } {
  return typeof event === "object" && event !== null && "waitUntil" in event && typeof event.waitUntil === "function"
}

export function startBackground(config: ExtensionSettings) {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: config.openPanelOnActionClick })
  const scriptsReady = registerLiveContent(config)
  globalThis.addEventListener("install", (event) => {
    if (isInstallEvent(event)) event.waitUntil(scriptsReady)
  }, { once: true })
  const handleCapture = createBackgroundHandler(chrome, chrome.storage[config.storageArea])
  const handleLiveCapture = createLiveCaptureHandler({
    runtime: chrome.runtime, tabs: chrome.tabs, restrictedPage: url => restrictedPage(config, url),
  })
  chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    const reply = handleCapture(message, sender) ?? handleLiveCapture(message, sender)
    if (reply) {
      void reply.then(respond)
      return true
    }
  })
}
