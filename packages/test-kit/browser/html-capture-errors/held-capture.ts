import type { Page } from "@playwright/test"

declare global {
  interface Window {
    captureHeld: Promise<void>
    releaseHeldCapture?: (replacement?: string) => Promise<void>
  }
}

export async function holdCaptureReply(page: Page) {
  await page.evaluate(() => {
    const held = Promise.withResolvers<undefined>()
    window.captureHeld = held.promise
    // Hold the real extension reply at the page boundary so the test controls when it arrives.
    function hold(event: MessageEvent<unknown>) {
      const { source, origin, data } = event
      if (source !== window || origin !== location.origin ||
        typeof data !== "object" || data === null ||
        !("reviewDesk" in data) || data.reviewDesk !== "captured" ||
        !("id" in data) || typeof data.id !== "string" ||
        !("dataUrl" in data) || typeof data.dataUrl !== "string" ||
        !data.dataUrl.startsWith("data:image/png;base64,")) return

      event.stopImmediatePropagation()
      window.removeEventListener("message", hold, true)
      window.releaseHeldCapture = (replacement) => {
        delete window.releaseHeldCapture
        const replyId = data.id
        return new Promise<void>((resolve) => {
          function delivered({ source, data }: MessageEvent<unknown>) {
            if (source !== window || typeof data !== "object" || data === null ||
              !("reviewDesk" in data) || data.reviewDesk !== "captured" ||
              !("id" in data) || data.id !== replyId) return
            window.removeEventListener("message", delivered)
            resolve()
          }
          window.addEventListener("message", delivered)
          window.postMessage(replacement === undefined ? data : { ...data, dataUrl: replacement }, origin)
        })
      }
      held.resolve(undefined)
    }

    window.addEventListener("message", hold, true)
  })
}

export async function waitForHeldCapture(page: Page) {
  await page.evaluate(() => window.captureHeld)
}

export async function releaseCaptureReply(page: Page, replacement?: string) {
  await page.evaluate(async (dataUrl) => {
    const release = window.releaseHeldCapture
    if (!release) throw new Error("Missing extension capture reply")
    await release(dataUrl)
    // Give the reply handler and the resulting React render a turn before asserting absence.
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
    })
  }, replacement)
}
