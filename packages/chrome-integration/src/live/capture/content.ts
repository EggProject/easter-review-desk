import type { PageMessage } from "@easter-review-desk/page-capture/messages"
import { createLiveOverlay } from "@easter-review-desk/page-capture/overlay"
import { decodePanelMessage, livePanelPort } from "@easter-review-desk/page-capture/panel-message"

export function startLiveContent() {
  async function send(message: PageMessage) {
    try {
      if (await chrome.runtime.sendMessage(message) === true) return
    } catch {
      // The panel might have closed before it could acknowledge the message.
    }
    if (message.live === "mark" && overlay.discard(message.mark.id)) {
      overlay.setPicking(false)
    }
  }

  const overlay = createLiveOverlay({
    onMark(mark) { void send({ live: "mark", mark }) },
    onCancel() { void send({ live: "cancelled" }) },
  })

  let panel: chrome.runtime.Port | undefined
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== livePanelPort || port.sender?.id !== chrome.runtime.id || port.sender.tab !== undefined) return
    panel = port
    port.onDisconnect.addListener(() => {
      if (panel !== port) return
      panel = undefined
      overlay.stop()
    })
  })

  chrome.runtime.onMessage.addListener((value: unknown, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.tab !== undefined) return
    const message = decodePanelMessage(value)
    if (!message) return
    switch (message.live) {
      case "restore":
        overlay.restore(message.marks)
        break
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
      case "remove":
        overlay.remove(message.id)
        break
      case "clear":
        overlay.stop()
        break
    }
    respond(true)
  })

  // Chrome closes the port when caching a page but restores its old overlay and input state.
  window.addEventListener("pageshow", (event) => {
    if (!event.isTrusted || !event.persisted) return
    panel = undefined
    overlay.stop()
    void send({ live: "ready" })
  })

  // A new document has a new overlay even when reloading the same URL.
  void send({ live: "ready" })
}
