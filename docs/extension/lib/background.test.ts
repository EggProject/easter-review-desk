import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { createBackgroundHandler } from "./background"

const origin = "http://localhost:3000"
const top = {
  origin,
  frameId: 0,
  tab: { id: 7, windowId: 2, active: true },
}
const app = top
const dataUrl = "data:image/png;base64,abc"
const capture = { reviewDesk: "capture", id: "mark" }
const hello = { reviewDesk: "hello", id: "hello" }

function setup() {
  const captureVisibleTab =
    vi.fn<(windowId: number, options: { format: "png" }) => Promise<string>>()
  captureVisibleTab.mockResolvedValue(dataUrl)
  const get = vi.fn<(tabId: number) => Promise<typeof top.tab>>()
  get.mockResolvedValue(top.tab)
  const getManifest = vi.fn(() => ({ version: "0.1.0" }))
  const handle = createBackgroundHandler({
    runtime: { getManifest },
    tabs: { captureVisibleTab, get },
  })
  return { handle, captureVisibleTab, get, getManifest }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

test("refuses disallowed origins and frames", () => {
  const { handle, captureVisibleTab, getManifest } = setup()
  for (const sender of [
    { ...app, origin: undefined },
    { ...app, origin: "null" },
    { ...app, origin: "https://example.com" },
    { ...app, frameId: 1 },
  ]) {
    for (const request of [hello, capture]) {
      expect(handle(request, sender)).toEqual({
        reviewDesk: "refused",
        id: request.id,
      })
    }
  }
  expect(captureVisibleTab).not.toHaveBeenCalled()
  expect(getManifest).not.toHaveBeenCalled()
  expect(handle(hello, app)).toEqual({
    reviewDesk: "ready",
    id: hello.id,
    version: "0.1.0",
  })
})

test("reports an unavailable tab", () => {
  const { handle } = setup()
  expect(handle(hello, { origin })).toBeUndefined()
  for (const tab of [undefined, { id: 7 }]) {
    expect(handle(capture, { origin, frameId: 0, tab })).toEqual({
      reviewDesk: "capture-failed",
      id: capture.id,
      error: "tab",
    })
  }
})

test("reserves starts before waiting and reports Chrome capture errors", async () => {
  const setTimer = vi.spyOn(globalThis, "setTimeout")
  const { handle, captureVisibleTab } = setup()
  captureVisibleTab.mockRejectedValueOnce(new Error("Chrome rejected capture"))
  const requests = Array.from({ length: 5 }, (_, index) => {
    const id = String(index)
    return handle({ ...capture, id }, app)
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  expect(setTimer).toHaveBeenCalledWith(expect.any(Function), 2100)
  expect(await requests[0]).toEqual({
    reviewDesk: "capture-failed",
    id: "0",
    error: "Chrome rejected capture",
  })
  await vi.advanceTimersByTimeAsync(1049)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(captureVisibleTab).toHaveBeenCalledTimes(4)
  await vi.advanceTimersByTimeAsync(1049)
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
    return handle({ ...capture, id }, app)
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  now = 1900
  await vi.advanceTimersByTimeAsync(2100)
  expect(captureVisibleTab).toHaveBeenCalledTimes(4)
  now = 2950
  await vi.advanceTimersByTimeAsync(1049)
  expect(captureVisibleTab).toHaveBeenCalledTimes(4)
  await vi.advanceTimersByTimeAsync(1)
  expect(captureVisibleTab).toHaveBeenCalledTimes(5)
  await Promise.all(requests)
})

function requestCapture(
  handle: ReturnType<typeof createBackgroundHandler>,
  id: string
) {
  return handle({ ...capture, id }, app)
}

test("refuses inactive senders before asking Chrome", async () => {
  const { handle, get, captureVisibleTab } = setup()
  for (const active of [false, undefined]) {
    expect(
      await handle(capture, { ...app, tab: { ...app.tab, active } })
    ).toEqual({
      reviewDesk: "capture-failed",
      id: capture.id,
      error: "inactive",
    })
  }
  expect(get).not.toHaveBeenCalled()
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

test.each([
  { ...top.tab, active: false },
  { ...top.tab, windowId: 3 },
])("rechecks the tab after its quota wait with tab state %j", async (tab) => {
  const { handle, get, captureVisibleTab } = setup()
  await requestCapture(handle, "first")
  await requestCapture(handle, "second")
  const queued = requestCapture(handle, "queued")
  await vi.advanceTimersByTimeAsync(0)
  expect(get).toHaveBeenCalledTimes(4)
  get.mockResolvedValue(tab)
  await vi.advanceTimersByTimeAsync(1050)
  expect(await queued).toEqual({
    reviewDesk: "capture-failed",
    id: "queued",
    error: "inactive",
  })
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
})

test.each([
  { ...top.tab, active: false },
  { ...top.tab, windowId: 3 },
])(
  "discards the screenshot when the tab changes during capture to %j",
  async (tab) => {
    const { handle, get, captureVisibleTab } = setup()
    const picture = Promise.withResolvers<string>()
    captureVisibleTab.mockReturnValueOnce(picture.promise)
    const result = requestCapture(handle, "changed")
    await vi.advanceTimersByTimeAsync(0)
    expect(captureVisibleTab).toHaveBeenCalledTimes(1)
    get.mockResolvedValue(tab)
    picture.resolve(dataUrl)
    expect(await result).toEqual({
      reviewDesk: "capture-failed",
      id: "changed",
      error: "inactive",
    })
  }
)

test("refuses the seventh simultaneous capture and recovers after the queue drains", async () => {
  const { handle, captureVisibleTab } = setup()
  const requests = Array.from({ length: 7 }, (_, index) =>
    Promise.resolve(requestCapture(handle, String(index)))
  )
  const busy = vi.fn()
  void requests[6]?.then(busy)
  await vi.advanceTimersByTimeAsync(0)
  expect(busy).toHaveBeenCalledExactlyOnceWith({
    reviewDesk: "capture-failed",
    id: "6",
    error: "busy",
  })
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1050)
  expect(captureVisibleTab).toHaveBeenCalledTimes(4)
  await vi.advanceTimersByTimeAsync(1050)
  expect(captureVisibleTab).toHaveBeenCalledTimes(6)
  expect(await Promise.all(requests.slice(0, 6))).toEqual(
    Array.from({ length: 6 }, (_, index) => ({
      reviewDesk: "captured",
      id: String(index),
      dataUrl,
    }))
  )
  const recovery = ["recovery-first", "recovery-second"].map((id) =>
    requestCapture(handle, id)
  )
  await vi.advanceTimersByTimeAsync(1050)
  expect(captureVisibleTab).toHaveBeenCalledTimes(8)
  expect(await Promise.all(recovery)).toMatchObject([
    { reviewDesk: "captured", id: "recovery-first" },
    { reviewDesk: "captured", id: "recovery-second" },
  ])
})

test("releases reservations when queued captures become inactive", async () => {
  const { handle, get, captureVisibleTab } = setup()
  const requests = Array.from({ length: 4 }, (_, index) =>
    requestCapture(handle, String(index))
  )
  await vi.advanceTimersByTimeAsync(0)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  get.mockResolvedValue({ ...top.tab, active: false })
  await vi.advanceTimersByTimeAsync(1050)
  expect(await Promise.all(requests.slice(2))).toEqual([
    { reviewDesk: "capture-failed", id: "2", error: "inactive" },
    { reviewDesk: "capture-failed", id: "3", error: "inactive" },
  ])
  get.mockResolvedValue(top.tab)
  await vi.advanceTimersByTimeAsync(50)
  const next = requestCapture(handle, "next")
  await vi.advanceTimersByTimeAsync(0)
  expect(performance.now()).toBe(1100)
  expect(captureVisibleTab).toHaveBeenCalledTimes(3)
  expect(await next).toEqual({ reviewDesk: "captured", id: "next", dataUrl })
})

test("does not capture when the tab lookup runs past the app timeout", async () => {
  const { handle, get, captureVisibleTab } = setup()
  const tab = Promise.withResolvers<typeof top.tab>()
  get.mockReturnValueOnce(tab.promise)
  const result = requestCapture(handle, "late")
  await vi.advanceTimersByTimeAsync(3000)
  tab.resolve(top.tab)
  expect(await result).toEqual({
    reviewDesk: "capture-failed",
    id: "late",
    error: "busy",
  })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})
