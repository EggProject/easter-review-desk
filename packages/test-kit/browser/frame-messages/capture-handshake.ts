import type { Page } from "@playwright/test"
import type { CaptureReply } from "@easter-review-desk-mcp/contract/extension/reply"

declare global {
  interface Window {
    holdFixtureCapture?: boolean
    releaseFixtureCapture?: () => void
  }
}

export async function provideCaptureHandshake(page: Page) {
  await page.addInitScript(() => {
    if (window !== window.top) return
    window.addEventListener("message", ({ source, origin, data }: MessageEvent<unknown>) => {
      if (source !== window || origin !== location.origin ||
        typeof data !== "object" || data === null ||
        !("reviewDesk" in data) || !("id" in data) || typeof data.id !== "string") return
      let reply: CaptureReply
      if (data.reviewDesk === "hello") {
        reply = { reviewDesk: "ready", id: data.id, version: "fixture" }
      } else if (data.reviewDesk === "capture") {
        const canvas = document.createElement("canvas")
        canvas.width = window.innerWidth
        canvas.height = window.innerHeight
        reply = { reviewDesk: "captured", id: data.id, dataUrl: canvas.toDataURL("image/png") }
      } else return
      if (reply.reviewDesk === "captured" && window.holdFixtureCapture) {
        window.releaseFixtureCapture = () => {
          window.holdFixtureCapture = false
          delete window.releaseFixtureCapture
          window.postMessage(reply, origin)
        }
        return
      }
      window.postMessage(reply, origin)
    })
  })
}
