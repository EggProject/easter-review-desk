import { defineContentScript } from "wxt/utils/define-content-script"
import { createContentHandler } from "../lib/capture/content.ts"

export default defineContentScript({
  matches: ["*://*/*"],
  // Frames need the bridge to receive the worker's refusal.
  allFrames: true,
  matchOriginAsFallback: true,
  runAt: "document_start",
  noScriptStartedPostMessage: true,
  main(ctx) {
    const handle = createContentHandler(window, chrome.runtime, chrome.storage.local)
    ctx.addEventListener(window, "message", (event) => void handle(event))
  },
})
