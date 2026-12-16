import type { Page } from "@playwright/test"

declare global {
  interface Window {
    captureRequests: { id: string; time: number }[]
    captureReplies: { id: string; kind: string; error?: string }[]
    captureFailureTime?: number
    captureClickTimes: number[]
  }
}

export async function traceClicks(page: Page) {
  await page.addInitScript(() => {
    if (window === window.top) return
    window.captureClickTimes = []
    window.addEventListener("pointerup", (event) => {
      if (event.isTrusted && event.button === 0) window.captureClickTimes.push(event.timeStamp)
    }, { capture: true })
  })
}

export async function traceCapture(page: Page) {
  await page.evaluate(() => {
    window.captureRequests = []
    window.captureReplies = []
    window.addEventListener("message", ({ source, origin, data }: MessageEvent<unknown>) => {
      if (source !== window || origin !== location.origin ||
        typeof data !== "object" || data === null || !("id" in data) || typeof data.id !== "string" ||
        !("reviewDesk" in data)) return
      if (data.reviewDesk === "capture") window.captureRequests.push({ id: data.id, time: performance.now() })
      if (data.reviewDesk === "captured" || data.reviewDesk === "refused" || data.reviewDesk === "capture-failed") {
        const error = "error" in data && typeof data.error === "string" ? data.error : undefined
        window.captureReplies.push({ id: data.id, kind: data.reviewDesk, error })
      }
    })
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-slot="toast-description"]')) {
        window.captureFailureTime = performance.now()
        observer.disconnect()
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
}
