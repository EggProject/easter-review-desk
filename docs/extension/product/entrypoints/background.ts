import { defineBackground } from "wxt/utils/define-background"
import { createBackgroundHandler } from "../lib/capture/background.ts"
import { createLiveCaptureHandler } from "../lib/live/capture/background.ts"

const liveContentId = "review-desk-live-content"

// WXT builds entrypoints/live-content.ts as an unlisted script, so the worker
// registers it as the content script of live pages.
async function registerLiveContent() {
  const scripts = await chrome.scripting.getRegisteredContentScripts()
  if (scripts.some((script) => script.id === liveContentId)) return
  await chrome.scripting.registerContentScripts([
    {
      id: liveContentId,
      matches: ["*://*/*"],
      js: ["live-content.js"],
      runAt: "document_start",
      persistAcrossSessions: true,
    },
  ])
}

export default defineBackground(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  void registerLiveContent()
  const handleCapture = createBackgroundHandler(chrome, chrome.storage.local)
  const handleLiveCapture = createLiveCaptureHandler(chrome)
  chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    const reply = handleCapture(message, sender) ?? handleLiveCapture(message, sender)
    if (reply) {
      void reply.then(respond)
      return true
    }
  })
})
