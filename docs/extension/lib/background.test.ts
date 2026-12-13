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

test("reports Chrome capture errors", async () => {
  const { handle, captureVisibleTab } = setup()
  captureVisibleTab.mockRejectedValueOnce(new Error("Chrome rejected capture"))
  expect(await handle(capture, app)).toEqual({
    reviewDesk: "capture-failed",
    id: capture.id,
    error: "Chrome rejected capture",
  })
})

test("asks Chrome for every capture at once and passes on its refusal", async () => {
  const setTimer = vi.spyOn(globalThis, "setTimeout")
  const { handle, captureVisibleTab } = setup()
  const refusal = "This request exceeds the quota."
  captureVisibleTab
    .mockResolvedValueOnce(dataUrl)
    .mockResolvedValueOnce(dataUrl)
    .mockRejectedValueOnce(new Error(refusal))
  const replies = await Promise.all(
    ["0", "1", "2"].map((id) => requestCapture(handle, id))
  )
  expect(captureVisibleTab).toHaveBeenCalledTimes(3)
  expect(setTimer).not.toHaveBeenCalled()
  expect(replies).toEqual([
    { reviewDesk: "captured", id: "0", dataUrl },
    { reviewDesk: "captured", id: "1", dataUrl },
    { reviewDesk: "capture-failed", id: "2", error: refusal },
  ])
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
])("does not capture a tab that Chrome reports as %j", async (tab) => {
  const { handle, get, captureVisibleTab } = setup()
  get.mockResolvedValue(tab)
  expect(await requestCapture(handle, "moved")).toEqual({
    reviewDesk: "capture-failed",
    id: "moved",
    error: "inactive",
  })
  expect(captureVisibleTab).not.toHaveBeenCalled()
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
