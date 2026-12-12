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
    captureVisibleTab(
      windowId: number,
      options: { format: "png" }
    ): Promise<string>
  }
}

type Sender = {
  origin?: string
  frameId?: number
  tab?: { id?: number; windowId?: number }
}

const offsetLifetime = 1000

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

export function createBackgroundHandler(browser: CaptureBrowser) {
  const offsets = new Offsets()
  const starts: number[] = []
  const actualStarts: number[] = []

  function remainingWait(planned: number) {
    const now = performance.now()
    // Delayed timers can make distinct reservations become runnable together.
    return Math.max(planned - now, captureWait(actualStarts, now))
  }

  async function reserveStart() {
    const now = performance.now()
    const wait = captureWait(starts, now)
    const planned = now + wait
    starts.push(planned)
    if (starts.length > 2) starts.shift()
    let remaining = remainingWait(planned)
    while (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.ceil(remaining)))
      remaining = remainingWait(planned)
    }
    actualStarts.push(performance.now())
    if (actualStarts.length > 2) actualStarts.shift()
  }

  async function capture(id: string, key: string, windowId: number) {
    const offset = await offsets.take(key)
    if (!offset) return captureFailure(id, "offset")
    await reserveStart()
    const dataUrl = await browser.tabs.captureVisibleTab(windowId, {
      format: "png",
    })
    return { reviewDesk: "captured", id, dataUrl, ...offset } as const
  }

  return function handle(
    value: unknown,
    sender: Sender
  ): RuntimeReply | Promise<RuntimeReply> | undefined {
    const request = parseRuntimeRequest(value)
    if (!request) return
    const { id, reviewDesk } = request
    const tabId = sender.tab?.id
    const key = `${tabId}:${id}`

    if (reviewDesk === "offset") {
      if (sender.frameId !== 0 || tabId === undefined) return
      const { x, y, viewportWidth } = request
      offsets.store(key, { x, y, viewportWidth })
      return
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
    return capture(id, key, windowId)
      .catch((error: unknown) => captureFailure(id, error))
      .finally(() => offsets.delete(key))
  }
}
