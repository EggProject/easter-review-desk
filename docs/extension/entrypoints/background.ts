import { browser } from "wxt/browser"
import { defineBackground } from "wxt/utils/define-background"
import { createBackgroundHandler } from "../lib/background"

export default defineBackground({
  main() {
    const handle = createBackgroundHandler(browser)
    browser.runtime.onMessage.addListener((message, sender, respond) => {
      const reply = handle(message, sender)
      if (reply instanceof Promise) {
        void reply.then(respond)
        return true
      }
      if (reply) respond(reply)
    })
  },
})
