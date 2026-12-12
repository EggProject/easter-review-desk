import {
  captureFailure,
  parseRuntimeRequest,
  type RuntimeReply,
} from "./messages"
import { allowedOrigin } from "./origin"
import { captureWait } from "./quota"

type CaptureBrowser = {
  runtime: { getManifest(): { version: string } }
  tabs: {
    get(tabId: number): Promise<{ active: boolean; windowId: number }>
    captureVisibleTab(
      windowId: number,
      options: { format: "png" }
    ): Promise<string>
  }
}

type Sender = {
  origin?: string
  frameId?: number
  tab?: { id?: number; windowId?: number; active?: boolean }
}

const maxPlannedDelay = 2500
const captureDeadline = 3000

class CaptureQuota {
  private starts: { planned: number }[] = []
  private actualStarts: number[] = []

  remainingWait(planned: number) {
    const now = performance.now()
    // Delayed timers can make distinct reservations become runnable together.
    return Math.max(planned - now, captureWait(this.actualStarts, now))
  }

  reserve(arrived: number) {
    const now = performance.now()
    const wait = captureWait(
      [...this.actualStarts, ...this.starts.map((start) => start.planned)],
      now
    )
    const planned = now + wait
    if (planned - arrived > maxPlannedDelay) return
    const reservation = { planned }
    this.starts.push(reservation)
    return reservation
  }

  release(reservation: { planned: number }) {
    this.starts = this.starts.filter((start) => start !== reservation)
  }

  recordStart() {
    this.actualStarts.push(performance.now())
    if (this.actualStarts.length > 2) this.actualStarts.shift()
  }
}

type Capture = {
  id: string
  tabId: number
  windowId: number
  arrived: number
}

async function capture(
  browser: CaptureBrowser,
  quota: CaptureQuota,
  request: Capture
): Promise<RuntimeReply> {
  const { id, arrived } = request
  const reservation = quota.reserve(arrived)
  if (!reservation) return captureFailure(id, "busy")
  try {
    return await captureReserved(browser, quota, request, reservation)
  } finally {
    quota.release(reservation)
  }
}

async function captureReserved(
  browser: CaptureBrowser,
  quota: CaptureQuota,
  request: Capture,
  reservation: { planned: number }
): Promise<RuntimeReply> {
  const { id, tabId, windowId, arrived } = request
  const { planned } = reservation
  let wait = quota.remainingWait(planned)
  while (true) {
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.ceil(wait)))
    }
    const before = await browser.tabs.get(tabId)
    if (!before.active || before.windowId !== windowId) {
      return captureFailure(id, "inactive")
    }
    if (performance.now() - arrived >= captureDeadline) {
      return captureFailure(id, "busy")
    }
    wait = quota.remainingWait(planned)
    if (wait === 0) break
  }
  quota.release(reservation)
  quota.recordStart()
  const dataUrl = await browser.tabs.captureVisibleTab(windowId, {
    format: "png",
  })
  const after = await browser.tabs.get(tabId)
  if (!after.active || after.windowId !== windowId) {
    return captureFailure(id, "inactive")
  }
  return { reviewDesk: "captured", id, dataUrl }
}

export function createBackgroundHandler(browser: CaptureBrowser) {
  const quota = new CaptureQuota()

  return function handle(
    value: unknown,
    sender: Sender
  ): RuntimeReply | Promise<RuntimeReply> | undefined {
    const arrived = performance.now()
    const request = parseRuntimeRequest(value)
    if (!request) return
    const { id, reviewDesk } = request
    const tabId = sender.tab?.id
    if (reviewDesk === "hello" && !sender.tab) return
    if (!allowedOrigin(sender.origin) || sender.frameId !== 0) {
      return { reviewDesk: "refused", id }
    }
    if (reviewDesk === "hello") {
      return {
        reviewDesk: "ready",
        id,
        version: browser.runtime.getManifest().version,
      }
    }
    const windowId = sender.tab?.windowId
    if (tabId === undefined || windowId === undefined) {
      return captureFailure(id, "tab")
    }
    if (!sender.tab?.active) {
      return captureFailure(id, "inactive")
    }
    return capture(browser, quota, { id, tabId, windowId, arrived }).catch(
      (error: unknown) => captureFailure(id, error)
    )
  }
}
