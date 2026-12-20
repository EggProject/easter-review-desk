import { config } from "../config/settings.ts"
import { defineContentScript } from "wxt/utils/define-content-script"
import { createContentHandler } from "../capture/content.ts"

export default defineContentScript({
  matches: [...config.matches],
  // Frames need the bridge to receive the worker's refusal.
  allFrames: config.allFrames,
  matchOriginAsFallback: config.matchOriginAsFallback,
  runAt: config.runAt,
  noScriptStartedPostMessage: config.noScriptStartedPostMessage,
  main(ctx) {
    const handle = createContentHandler(window, chrome.runtime, chrome.storage[config.storageArea])
    ctx.addEventListener(window, "message", (event) => void handle(event))
  },
})
