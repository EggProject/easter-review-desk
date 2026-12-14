/// <reference lib="dom" />

import { anchorCore } from "@easter-review-desk-mcp/mark-engine/anchor"
import { frameMarks } from "@easter-review-desk-mcp/mark-engine/frame-marks"

const script = document.currentScript
if (script instanceof HTMLScriptElement) {
  const { deskAddress, frameSignal } = script.dataset
  script.remove()
  if (deskAddress && frameSignal && parent !== window) {
    const deskOrigin = decodeURIComponent(deskAddress)
    frameMarks(anchorCore(), frameSignal, deskOrigin)
    // Queue the signal for the Desk before submitted scripts can send messages.
    parent.postMessage({ desk: "ready", token: frameSignal }, deskOrigin)
  }
}
