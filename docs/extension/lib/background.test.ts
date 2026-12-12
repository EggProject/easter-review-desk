import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { createBackgroundHandler } from "./background"

const origin = "http://localhost:3000"
const top = {
  origin: "https://outer.example",
  frameId: 0,
  tab: { id: 7, windowId: 2 },
}
const app = { ...top, origin, frameId: 2 }
const dataUrl = "data:image/png;base64,abc"
const offset = {
  reviewDesk: "offset",
  id: "mark",
  x: 25,
  y: 30,
  viewportWidth: 1400,
}
const capture = { reviewDesk: "capture", id: offset.id }
const hello = { reviewDesk: "hello", id: "hello" }

function setup() {
  const captureVisibleTab =
    vi.fn<(windowId: number, options: { format: "png" }) => Promise<string>>()
  captureVisibleTab.mockResolvedValue(dataUrl)
  const getManifest = vi.fn(() => ({ version: "0.1.0" }))
  const handle = createBackgroundHandler({
    runtime: { getManifest },
    tabs: { captureVisibleTab },
  })
  return { handle, captureVisibleTab, getManifest }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

test("refuses disallowed origins and clears their capture offsets", async () => {
  const { handle, captureVisibleTab, getManifest } = setup()
  handle(offset, top)
  for (const denied of [undefined, "null", "https://example.com"]) {
    expect(handle(hello, { ...app, origin: denied })).toEqual({
      reviewDesk: "refused",
      id: hello.id,
    })
    expect(handle(capture, { ...app, origin: denied })).toEqual({
      reviewDesk: "refused",
      id: capture.id,
    })
  }
  expect(getManifest).not.toHaveBeenCalled()
  expect(handle(hello, app)).toEqual({
    reviewDesk: "ready",
    id: hello.id,
    version: "0.1.0",
  })
  const result = handle(capture, app)
  await vi.advanceTimersByTimeAsync(1000)
  expect(await result).toEqual({
    reviewDesk: "capture-failed",
    id: capture.id,
    error: "offset",
  })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

test("uses the first offset from the matching tab and top frame", async () => {
  const { handle, captureVisibleTab } = setup()
  const result = handle(capture, app)
  handle({ ...offset, x: -1 }, app)
  handle({ ...offset, x: -2 }, { ...top, tab: { ...top.tab, id: 8 } })
  handle({ ...offset, id: "another", x: -3 }, top)
  await vi.advanceTimersByTimeAsync(999)
  expect(captureVisibleTab).not.toHaveBeenCalled()
  handle(offset, top)
  handle({ ...offset, x: -4 }, top)
  expect(await result).toEqual({
    ...offset,
    reviewDesk: "captured",
    dataUrl,
  })
  expect(captureVisibleTab).toHaveBeenCalledExactlyOnceWith(2, {
    format: "png",
  })
  const repeated = handle(capture, app)
  await vi.advanceTimersByTimeAsync(1000)
  expect(await repeated).toEqual({
    reviewDesk: "capture-failed",
    id: capture.id,
    error: "offset",
  })
})

test("expires an unused offset and reports an unavailable tab", async () => {
  const { handle, captureVisibleTab } = setup()
  expect(handle(hello, { origin })).toBeUndefined()
  expect(handle(offset, { origin, frameId: 0 })).toBeUndefined()
  for (const tab of [undefined, { id: 7 }]) {
    expect(handle(capture, { origin, tab })).toEqual({
      reviewDesk: "capture-failed",
      id: capture.id,
      error: "tab",
    })
  }
  handle(offset, top)
  await vi.advanceTimersByTimeAsync(1000)
  const result = handle(capture, app)
  await vi.advanceTimersByTimeAsync(1000)
  expect(await result).toEqual({
    reviewDesk: "capture-failed",
    id: capture.id,
    error: "offset",
  })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

test("reserves starts before waiting and reports Chrome capture errors", async () => {
  const setTimer = vi.spyOn(globalThis, "setTimeout")
  const { handle, captureVisibleTab } = setup()
  captureVisibleTab.mockRejectedValueOnce(new Error("Chrome rejected capture"))
  const requests = Array.from({ length: 5 }, (_, index) => {
    const id = String(index)
    handle({ ...offset, id }, top)
    return handle({ ...capture, id }, app)
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  expect(setTimer).toHaveBeenCalledWith(expect.any(Function), 2000)
  expect(await requests[0]).toEqual({
    reviewDesk: "capture-failed",
    id: "0",
    error: "Chrome rejected capture",
  })
  const repeated = handle({ ...capture, id: "0" }, app)
  await vi.advanceTimersByTimeAsync(999)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(captureVisibleTab).toHaveBeenCalledTimes(4)
  expect(await repeated).toEqual({
    reviewDesk: "capture-failed",
    id: "0",
    error: "offset",
  })
  await vi.advanceTimersByTimeAsync(999)
  expect(captureVisibleTab).toHaveBeenCalledTimes(4)
  await vi.advanceTimersByTimeAsync(1)
  expect(captureVisibleTab).toHaveBeenCalledTimes(5)
  await Promise.all(requests)
})

test("rechecks the quota when delayed timers wake at the same time", async () => {
  let now = 0
  vi.spyOn(performance, "now").mockImplementation(() => now)
  const { handle, captureVisibleTab } = setup()
  const requests = Array.from({ length: 5 }, (_, index) => {
    const id = String(index)
    handle({ ...offset, id }, top)
    return handle({ ...capture, id }, app)
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  now = 2000
  await vi.advanceTimersByTimeAsync(2000)
  expect(captureVisibleTab).toHaveBeenCalledTimes(4)
  now = 3000
  await vi.advanceTimersByTimeAsync(1000)
  expect(captureVisibleTab).toHaveBeenCalledTimes(5)
  await Promise.all(requests)
})
