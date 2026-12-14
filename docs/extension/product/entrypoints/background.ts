import { defineBackground } from "wxt/utils/define-background"
import { createBackgroundHandler } from "../lib/capture/background.ts"

export default defineBackground(() => {
  const handle = createBackgroundHandler(chrome, chrome.storage.local)
  chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    const reply = handle(message, sender)
    if (reply) {
      void reply.then(respond)
      return true
    }
  })
})
