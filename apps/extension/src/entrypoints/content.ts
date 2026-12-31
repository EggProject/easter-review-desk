import { config } from "../config/settings.ts"
import { defineContentScript } from "wxt/utils/define-content-script"
import { deskMessages } from "@easter-review-desk/chrome-integration/content"

export default defineContentScript({
  matches: [...config.matches],
  // Frames need the bridge to receive the worker's refusal.
  allFrames: config.allFrames,
  matchOriginAsFallback: config.matchOriginAsFallback,
  runAt: config.runAt,
  noScriptStartedPostMessage: config.noScriptStartedPostMessage,
  main(ctx) {
    ctx.addEventListener(window, "message", deskMessages(config.storageArea))
  },
})
