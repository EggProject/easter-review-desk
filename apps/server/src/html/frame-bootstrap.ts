/// <reference lib="dom" />

import { anchorCore } from "@easter-review-desk-mcp/mark-engine/anchor"
import { frameMarks } from "@easter-review-desk-mcp/mark-engine/frame-marks"
import type { BoundFrameReady } from "@easter-review-desk-mcp/contract/frame/messages"

const script = document.currentScript
if (script instanceof HTMLScriptElement) {
  const { deskAddress, frameSignal, frameBinding } = script.dataset
  script.remove()
  if (deskAddress && frameSignal && frameBinding && parent !== window) {
    const deskOrigin = decodeURIComponent(deskAddress)
    const deskWindow = parent
    const receipt = decodeURIComponent(frameBinding)
    const reload = location.reload.bind(location)
    window.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (!event.isTrusted || event.source !== deskWindow || event.origin !== deskOrigin) return
      const { data } = event
      if (typeof data !== "object" || data === null) return
      if ("desk" in data && data.desk === "frame-probe" &&
        "challenge" in data && typeof data.challenge === "string") {
        event.stopImmediatePropagation()
        const ready = { desk: "ready", token: data.challenge, receipt } satisfies typeof BoundFrameReady.Encoded
        deskWindow.postMessage(ready, deskOrigin)
      }
    }, { capture: true })
    window.addEventListener("pagehide", (event) => {
      if (event.isTrusted) deskWindow.postMessage({ desk: "frame-unload", token: frameSignal }, deskOrigin)
    }, { capture: true })
    window.addEventListener("pageshow", (event) => {
      if (event.isTrusted && event.persisted) reload()
    }, { capture: true })
    frameMarks(anchorCore(), frameSignal, deskOrigin)
  }
}
