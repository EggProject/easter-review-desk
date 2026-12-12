import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { createBackgroundHandler } from "./background"

const origin = "http://localhost:3000"
const top = {
  origin: "https://outer.example",
  frameId: 0,
  tab: { id: 7, windowId: 2, active: true },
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
  expect(handle({ ...offset, x: -1 }, app)).toBe(true)
  handle({ ...offset, x: -2 }, { ...top, tab: { ...top.tab, id: 8 } })
  handle({ ...offset, id: "another", x: -3 }, top)
  await vi.advanceTimersByTimeAsync(999)
  expect(captureVisibleTab).not.toHaveBeenCalled()
  expect(handle(offset, top)).toBe(true)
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
  expect(handle(offset, { origin, frameId: 0 })).toBe(true)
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
  expect(setTimer).toHaveBeenCalledWith(expect.any(Function), 2100)
  expect(await requests[0]).toEqual({
    reviewDesk: "capture-failed",
    id: "0",
    error: "Chrome rejected capture",
  })
  const repeated = handle({ ...capture, id: "0" }, app)
  await vi.advanceTimersByTimeAsync(999)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(captureVisibleTab).toHaveBeenCalledTimes(2)
  expect(await repeated).toEqual({
    reviewDesk: "capture-failed",
    id: "0",
    error: "offset",
  })
  await vi.advanceTimersByTimeAsync(50)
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
    handle({ ...offset, id }, top)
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
  handle({ ...offset, id }, top)
  return handle({ ...capture, id }, app)
}

test("refuses inactive senders before asking Chrome", async () => {
  const { handle, get, captureVisibleTab } = setup()
  for (const active of [false, undefined]) {
    handle(offset, top)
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
      ...offset,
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

test("counts the time spent waiting for the offset against the planned start", async () => {
  const { handle, captureVisibleTab } = setup()
  const result = Promise.resolve(handle(capture, app))
  const answer = vi.fn()
  void result.then(answer)
  await vi.advanceTimersByTimeAsync(500)
  const queued = Array.from({ length: 5 }, (_, index) =>
    requestCapture(handle, String(index))
  )
  handle(offset, top)
  await vi.advanceTimersByTimeAsync(0)
  expect(answer).toHaveBeenCalledExactlyOnceWith({
    reviewDesk: "capture-failed",
    id: capture.id,
    error: "busy",
  })
  await vi.advanceTimersByTimeAsync(2100)
  await Promise.all(queued)
  expect(captureVisibleTab).toHaveBeenCalledTimes(5)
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
