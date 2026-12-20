import { config } from "../config/settings.ts"
import { Effect, Option } from "effect"
import { defineContentScript } from "wxt/utils/define-content-script"
import { decodePanelMessage, livePanelPort, type LiveMark, type PageMessage } from "../live/capture/messages.ts"
import { createLiveOverlay } from "../live/capture/overlay.ts"

export default defineContentScript({
  matches: [...config.matches],
  runAt: config.runAt,
  main() {
    async function send(mark: LiveMark) {
      const message: PageMessage = { live: "mark", mark }
      try {
        await chrome.runtime.sendMessage(message)
      } catch {
        // No panel listens, so there is nothing to show and the page stays usable.
        overlay.stop()
      }
    }

    const overlay = createLiveOverlay({ onMark: (mark) => { void send(mark) } })

    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== livePanelPort || port.sender?.id !== chrome.runtime.id) return
      port.onDisconnect.addListener(() => { overlay.stop() })
    })

    chrome.runtime.onMessage.addListener((value: unknown, sender, respond) => {
      if (sender.id !== chrome.runtime.id || sender.tab !== undefined) return
      const message = Option.getOrUndefined(Effect.runSync(Effect.option(decodePanelMessage(value))))
      if (!message) return
      switch (message.live) {
        case "mode":
          overlay.setPicking(message.picking)
          break
        case "accepted":
          overlay.accept(message.id)
          break
        case "color":
          overlay.setColor(message.id, message.color)
          break
        case "discarded":
          overlay.discard(message.id)
          break
      }
      respond(true)
    })
  },
})
