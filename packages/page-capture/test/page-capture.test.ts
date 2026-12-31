import { afterEach, expect, it, vi } from "vitest"
import type { CaptureRequest } from "@easter-review-desk/extension-messages/request"
import { pageCapture } from "@easter-review-desk/page-capture/page-capture"

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function bridge() {
  vi.useFakeTimers()
  const origin = "https://desk.example"
  const postMessage = vi.fn<(request: CaptureRequest, origin: string) => void>()
  const listeners = new Set<(event: { source: unknown; origin: string; data: unknown }) => void>()
  vi.stubGlobal("window", {
    clearTimeout, setTimeout, postMessage, location: { origin },
    addEventListener(_type: string, receive: (event: { source: unknown; origin: string; data: unknown }) => void) {
      listeners.add(receive)
    },
    removeEventListener(_type: string, receive: (event: { source: unknown; origin: string; data: unknown }) => void) {
      listeners.delete(receive)
    },
  })
  return {
    capture: pageCapture({ availabilityMs: 50, requestMs: 100 }),
    listeners, postMessage,
    reply: (data: unknown, from = origin, source: unknown = window) => {
      for (const receive of listeners) receive({ source, origin: from, data })
    },
  }
}

it("accepts only a matching reply from the same window and origin", async () => {
  const { capture, postMessage, reply, listeners } = bridge()
  const state = vi.fn()
  const stop = capture.observe(state)
  const ready = { reviewDesk: "ready", id: postMessage.mock.calls[0]?.[0].id, version: "1" }
  reply(ready, "https://other.example")
  reply(ready, undefined, {})
  reply({ ...ready, id: "another" })
  expect(state).not.toHaveBeenCalled()
  reply(ready)
  expect(state).toHaveBeenCalledExactlyOnceWith("ready")
  stop()
  const picture = capture.request()
  const dataUrl = "data:image/png;base64,iVBORw0KGgo="
  reply({ reviewDesk: "captured", id: ready.id, dataUrl })
  expect(listeners.size).toBe(1)
  reply({ reviewDesk: "captured", id: postMessage.mock.calls[1]?.[0].id, dataUrl })
  await expect(picture).resolves.toBe(dataUrl)
  expect(listeners.size).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it("expires availability and capture independently and releases both listeners", async () => {
  const { capture, listeners } = bridge()
  const state = vi.fn()
  const stop = capture.observe(state)
  const picture = capture.request()
  vi.advanceTimersByTime(49)
  expect(state).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(state).toHaveBeenCalledExactlyOnceWith("missing")
  stop()
  vi.advanceTimersByTime(49)
  expect(listeners.size).toBe(1)
  vi.advanceTimersByTime(1)
  await expect(picture).rejects.toMatchObject({ reason: "timeout" })
  expect(listeners.size).toBe(0)
})
