import type { ElementHandle, Frame, Page } from "@playwright/test"

interface PreviewTrace {
  id: string
  loaded: boolean
  loadAt: number
  decode?: { ok: boolean; at: number }
  frameAt?: number
}

declare global {
  interface Window {
    captureRequests: { id: string; time: number }[]
    captureReplies: { id: string; kind: string; time: number; error?: string }[]
    captureFailureTime?: number
    captureClickTimes: number[]
    captureHover?: { x: number; y: number; at: number; target: Element }
    capturePreviews: PreviewTrace[]
    captureOverlays: { opacity: string; at: number }[]
    captureNote?: { value: string; at: number }
    captureProgress: { complete(index: number): void; wait(index: number): Promise<boolean> }
  }
}

export async function traceClicks(page: Page) {
  await page.addInitScript(() => {
    const completed = new Set<number>()
    const progress = new EventTarget()
    window.captureProgress = {
      complete(index) {
        completed.add(index)
        progress.dispatchEvent(new Event(String(index)))
      },
      async wait(index) {
        if (!completed.has(index)) {
          await new Promise<void>((resolve) => {
            progress.addEventListener(String(index), () => { resolve() }, { once: true })
          })
        }
        return true
      },
    }
    if (window === window.top) return
    window.captureClickTimes = []
    window.addEventListener("pointermove", ({ isTrusted, clientX, clientY, timeStamp, target }) => {
      if (isTrusted && target instanceof Element) window.captureHover = { x: clientX, y: clientY, at: timeStamp, target }
    }, { capture: true })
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
        window.captureReplies.push({ id: data.id, kind: data.reviewDesk, time: performance.now(), error })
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

export async function traceQuota(iframe: ElementHandle<HTMLElement | SVGElement>, frame: Frame) {
  await Promise.all([
    iframe.evaluate((iframe) => {
      window.capturePreviews = []
      const pictureAlt = "A megjelölt HTML-oldal"
      const returnToCart = () => { iframe.scrollIntoView({ block: "center", behavior: "instant" }) }
      const recordPreview = ({ target, type }: Event) => {
        const reply = window.captureReplies.at(-1)
        if (reply?.kind !== "captured" || !(target instanceof HTMLImageElement) ||
          target.alt !== pictureAlt || !target.closest("form")) return
        const preview: PreviewTrace = { id: reply.id, loaded: type === "load", loadAt: performance.now() }
        const index = window.capturePreviews.push(preview) - 1
        const recordDecode = (ok: boolean) => {
          preview.decode = { ok, at: performance.now() }
          requestAnimationFrame(() => { preview.frameAt = performance.now() })
        }
        void target.decode().then(() => { recordDecode(true) }, () => { recordDecode(false) })
        // The form scrolls during its load handler. Return to the cart before Chrome paints that scroll.
        target.addEventListener(type, () => {
          if (index === 1) returnToCart()
          window.captureProgress.complete(index)
        }, { once: true })
      }
      document.addEventListener("load", recordPreview, true)
      document.addEventListener("error", recordPreview, true)
      document.addEventListener("input", ({ isTrusted, target, timeStamp }) => {
        if (isTrusted && target instanceof HTMLTextAreaElement &&
          target.form?.querySelector('img[alt="' + pictureAlt + '"]')) {
          window.captureNote = { value: target.value, at: performance.timeOrigin + timeStamp }
          returnToCart()
        }
      })
    }),
    frame.evaluate(() => {
      const layer = document.querySelector("desk-marks-layer")
      if (!layer) throw new Error("Missing overlay")
      window.captureOverlays = []
      let hidden = false
      new MutationObserver(() => {
        const opacity = getComputedStyle(layer).opacity
        const index = window.captureClickTimes.length - 1
        // Each recovery must follow a hide for the same gesture, including the failed capture.
        if (opacity === "1" && hidden && index >= 0) {
          window.captureOverlays[index] = { opacity, at: performance.now() }
          window.captureProgress.complete(index)
        }
        hidden = opacity === "0"
      }).observe(layer, { attributes: true, attributeFilter: ["style"] })
    }),
  ])
}

export async function waitForNextClick(page: Page, frame: Frame, index: number) {
  // The preview scroll can take the iframe offscreen, where it may stop running animation frames.
  await Promise.all([
    page.waitForFunction((index) => window.captureProgress.wait(index), index),
    frame.waitForFunction((index) => window.captureProgress.wait(index), index),
  ])
}
