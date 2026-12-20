import { contractConfig } from "@easter-review-desk-mcp/contract/config"
import { expect, it, vi } from "@effect/vitest"
import { Deferred, Effect } from "effect"
import { createBackgroundHandler } from "@/capture/background.ts"
import { saveServerAddress } from "@/config/server-address.ts"
import { fakeStorage } from "../support/fake-storage.ts"

const origin = "http://127.0.0.1:3100"
const tab = { id: 7, windowId: 2, active: true }
const top = { origin, frameId: 0, tab }
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII="
const hello = { reviewDesk: "hello", id: "hello" }
const request = { reviewDesk: "capture", id: "capture" }

async function setup() {
  const storage = fakeStorage()
  await saveServerAddress(storage, origin + "/desk")
  const captureVisibleTab = vi.fn<(windowId: number, options: { format: "png" }) => Promise<string>>()
    .mockResolvedValue(png)
  const get = vi.fn<(tabId: number) => Promise<typeof tab>>().mockResolvedValue(tab)
  const browser = { runtime: { getManifest: () => ({ version: "0.1.0" }) }, tabs: { captureVisibleTab, get } }
  return { handle: createBackgroundHandler(browser, storage), storage, get, captureVisibleTab }
}

it("returns the manifest version and the visible tab PNG with their original IDs", async () => {
  const { handle, captureVisibleTab, get } = await setup()
  expect(await handle(hello, top)).toEqual({ reviewDesk: "ready", id: hello.id, version: "0.1.0" })
  expect(get).not.toHaveBeenCalled()
  expect(await handle(request, top)).toEqual({ reviewDesk: "captured", id: request.id, dataUrl: png })
  expect(get.mock.calls).toEqual([[tab.id], [tab.id]])
  expect(captureVisibleTab).toHaveBeenCalledExactlyOnceWith(tab.windowId, { format: "png" })
})

it.each([
  { name: "isolated HTML origin", sender: { ...top, origin: "http://127.0.0.1:3200" } },
  { name: "unrelated origin", sender: { ...top, origin: "http://127.0.0.1:3300" } },
  { name: "different scheme", sender: { ...top, origin: "https://127.0.0.1:3100" } },
  { name: "sandboxed frame", sender: { ...top, origin: "null", frameId: 1 } },
  { name: "same-origin frame", sender: { ...top, frameId: 1 } },
])("refuses requests from the $name with the original ID and no image", async ({ sender }) => {
  const { handle, captureVisibleTab, get } = await setup()
  for (const message of [hello, request]) {
    expect(await handle(message, sender)).toEqual({ reviewDesk: "refused", id: message.id })
  }
  expect(get).not.toHaveBeenCalled()
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("refuses requests after the saved address changes", async () => {
  const { handle, storage, captureVisibleTab } = await setup()
  await saveServerAddress(storage, "http://127.0.0.1:3200")
  expect(await handle(hello, top)).toEqual({ reviewDesk: "refused", id: hello.id })
  expect(await handle(request, top)).toEqual({ reviewDesk: "refused", id: request.id })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("ignores malformed requests and accepts the ID length limit", async () => {
  const { handle, captureVisibleTab } = await setup()
  const id = "a".repeat(contractConfig.envelopeIdLength)
  expect(handle({ ...request, serverUrl: origin }, top)).toBeUndefined()
  expect(handle({ ...request, id: id + "a" }, top)).toBeUndefined()
  expect(handle({ ...request, id: 7 }, top)).toBeUndefined()
  expect(await handle({ ...hello, id }, top)).toEqual({ reviewDesk: "ready", id, version: "0.1.0" })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("ignores hello without a tab and reports a capture with missing tab coordinates", async () => {
  const { handle, captureVisibleTab } = await setup()
  expect(handle(hello, { origin })).toBeUndefined()
  expect(await handle(request, { origin, frameId: 0, tab: { id: tab.id } })).toEqual({
    reviewDesk: "capture-failed", id: request.id, error: "tab",
  })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("fails an inactive request before querying the tab", async () => {
  const { handle, get, captureVisibleTab } = await setup()
  expect(await handle(request, { ...top, tab: { ...tab, active: false } })).toEqual({
    reviewDesk: "capture-failed", id: request.id, error: "inactive",
  })
  expect(get).not.toHaveBeenCalled()
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("fails a tab that goes inactive before capture", async () => {
  const { handle, get, captureVisibleTab } = await setup()
  get.mockResolvedValueOnce({ ...tab, active: false })
  expect(await handle(request, top)).toEqual({
    reviewDesk: "capture-failed", id: request.id, error: "inactive",
  })
  expect(get).toHaveBeenCalledExactlyOnceWith(tab.id)
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("fails a tab moved to another window before capture", async () => {
  const { handle, get, captureVisibleTab } = await setup()
  get.mockResolvedValueOnce({ ...tab, windowId: 9 })
  expect(await handle(request, top)).toEqual({
    reviewDesk: "capture-failed", id: request.id, error: "inactive",
  })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("discards the PNG when the tab goes inactive during capture", async () => {
  const { handle, get, captureVisibleTab } = await setup()
  captureVisibleTab.mockImplementationOnce(() => {
    get.mockResolvedValueOnce({ ...tab, active: false })
    return Promise.resolve(png)
  })
  expect(await handle(request, top)).toEqual({ reviewDesk: "capture-failed", id: request.id, error: "inactive" })
  expect(captureVisibleTab).toHaveBeenCalledTimes(1)
  expect(get.mock.calls).toEqual([[tab.id], [tab.id]])
})

it("passes Chrome's third capture error through while two concurrent captures can finish", async () => {
  const { handle, captureVisibleTab } = await setup()
  const picture = Effect.runSync(Deferred.make<string>())
  const pendingCapture = Effect.runPromise(Deferred.await(picture))
  const error = "This request exceeds the MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota."
  captureVisibleTab.mockReturnValueOnce(pendingCapture).mockReturnValueOnce(pendingCapture)
    .mockRejectedValueOnce(new Error(error))

  const first = handle({ ...request, id: "1" }, top)
  const second = handle({ ...request, id: "2" }, top)
  expect(await handle({ ...request, id: "3" }, top)).toEqual({
    reviewDesk: "capture-failed", id: "3", error,
  })
  expect(captureVisibleTab).toHaveBeenCalledTimes(3)

  await Effect.runPromise(Deferred.succeed(picture, png))
  expect(await Promise.all([first, second])).toEqual([
    { reviewDesk: "captured", id: "1", dataUrl: png },
    { reviewDesk: "captured", id: "2", dataUrl: png },
  ])
})
