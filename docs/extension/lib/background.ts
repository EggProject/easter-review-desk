import {
  captureFailure,
  parseRuntimeRequest,
  type RuntimeReply,
} from "./messages"
import type { ViewportOffset } from "./offset"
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

const offsetLifetime = 1000
const maxPlannedDelay = 2500
const captureDeadline = 3000

type OffsetSlot = {
  offset?: ViewportOffset
  timer: ReturnType<typeof setTimeout>
  result: Promise<ViewportOffset | undefined>
  resolve(offset: ViewportOffset | undefined): void
}

class Offsets {
  private slots = new Map<string, OffsetSlot>()

  private create(key: string) {
    const { promise, resolve } = Promise.withResolvers<
      ViewportOffset | undefined
    >()
    const timer = setTimeout(() => this.delete(key), offsetLifetime)
    const slot = { result: promise, resolve, timer }
    this.slots.set(key, slot)
    return slot
  }

  store(key: string, offset: ViewportOffset) {
    const slot: OffsetSlot = this.slots.get(key) ?? this.create(key)
    if (slot.offset) return
    slot.offset = offset
    slot.resolve(offset)
  }

  async take(key: string) {
    const slot = this.slots.get(key) ?? this.create(key)
    const offset = await slot.result
    clearTimeout(slot.timer)
    return offset
  }

  delete(key: string) {
    const slot = this.slots.get(key)
    if (!slot) return
    clearTimeout(slot.timer)
    slot.resolve(undefined)
    this.slots.delete(key)
  }
}

class CaptureQuota {
  private starts: number[] = []
  private actualStarts: number[] = []

  remainingWait(planned: number) {
    const now = performance.now()
    // Delayed timers can make distinct reservations become runnable together.
    return Math.max(planned - now, captureWait(this.actualStarts, now))
  }

  reserve(arrived: number) {
    const now = performance.now()
    const wait = Math.max(
      captureWait(this.starts, now),
      captureWait(this.actualStarts, now)
    )
    const planned = now + wait
    if (planned - arrived > maxPlannedDelay) return
    this.starts.push(planned)
    if (this.starts.length > 2) this.starts.shift()
    return planned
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
  offsets: Offsets,
  request: Capture
): Promise<RuntimeReply> {
  const { id, tabId, windowId, arrived } = request
  const offset = await offsets.take(`${tabId}:${id}`)
  if (!offset) return captureFailure(id, "offset")
  const planned = quota.reserve(arrived)
  if (planned === undefined) return captureFailure(id, "busy")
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
  quota.recordStart()
  const dataUrl = await browser.tabs.captureVisibleTab(windowId, {
    format: "png",
  })
  const after = await browser.tabs.get(tabId)
  if (!after.active || after.windowId !== windowId) {
    return captureFailure(id, "inactive")
  }
  return { reviewDesk: "captured", id, dataUrl, ...offset }
}

export function createBackgroundHandler(browser: CaptureBrowser) {
  const offsets = new Offsets()
  const quota = new CaptureQuota()

  return function handle(
    value: unknown,
    sender: Sender
  ): RuntimeReply | Promise<RuntimeReply> | true | undefined {
    const arrived = performance.now()
    const request = parseRuntimeRequest(value)
    if (!request) return
    const { id, reviewDesk } = request
    const tabId = sender.tab?.id
    const key = `${tabId}:${id}`

    if (reviewDesk === "offset") {
      if (sender.frameId === 0 && tabId !== undefined) {
        const { x, y, viewportWidth } = request
        offsets.store(key, { x, y, viewportWidth })
      }
      return true
    }

    if (reviewDesk === "hello" && !sender.tab) return
    if (!allowedOrigin(sender.origin)) {
      if (reviewDesk === "capture") offsets.delete(key)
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
      offsets.delete(key)
      return captureFailure(id, "tab")
    }
    if (!sender.tab?.active) {
      offsets.delete(key)
      return captureFailure(id, "inactive")
    }
    return capture(browser, quota, offsets, { id, tabId, windowId, arrived })
      .catch((error: unknown) => captureFailure(id, error))
      .finally(() => offsets.delete(key))
  }
}
