import { browser } from "wxt/browser"
import { defineContentScript } from "wxt/utils/define-content-script"
import { createContentHandler } from "../lib/content"

export default defineContentScript({
  matches: ["*://*/*"],
  allFrames: true,
  matchOriginAsFallback: true,
  runAt: "document_start",
  noScriptStartedPostMessage: true,
  main(ctx) {
    const handle = createContentHandler(window, browser.runtime)
    ctx.addEventListener(window, "message", (event) => void handle(event), {
      capture: true,
    })
  },
})
