import { expect, it, vi } from "@effect/vitest"
import type { CaptureRequest } from "@easter-review-desk/extension-messages/request"
import { createContentHandler } from "@easter-review-desk/page-capture/content"
import { saveServerAddress } from "@easter-review-desk/extension-sign-in/address-storage"
import { fakeStorage } from "../support/fake-storage.ts"

const origin = "http://127.0.0.1:3100"
const capture = { reviewDesk: "capture", id: "mark" }
const hello = { reviewDesk: "hello", id: "hello" }
const captured = { reviewDesk: "captured", id: capture.id, dataUrl: "data:image/png;base64,abc" }
const ready = { reviewDesk: "ready", id: hello.id, version: "0.1.0" }
const refused = { reviewDesk: "refused", id: capture.id }

class FakeWindow {
  top: unknown
  postMessage = vi.fn<(message: unknown, targetOrigin: string) => void>()

  constructor(readonly origin: string, framed: boolean) {
    this.top = framed ? {} : this
  }
}

async function setup(pageOrigin = origin, framed = false) {
  const storage = fakeStorage()
  await saveServerAddress(storage, origin + "/desk")
  const window = new FakeWindow(pageOrigin, framed)
  const sendMessage = vi.fn<(message: CaptureRequest) => Promise<unknown>>()
  const handle = createContentHandler(window, { sendMessage }, storage)
  return { window, sendMessage, handle, storage }
}

it("relays only its own valid page requests and posts matching replies to the exact origin", async () => {
  const { window, sendMessage, handle } = await setup()
  sendMessage.mockResolvedValueOnce(ready).mockResolvedValueOnce(captured)
  await handle({ source: {}, data: capture })
  await handle({ source: window, data: ready })
  await handle({ source: window, data: { ...hello, origin } })
  expect(sendMessage).not.toHaveBeenCalled()

  await handle({ source: window, data: hello })
  await handle({ source: window, data: capture })
  expect(sendMessage.mock.calls).toEqual([[hello], [capture]])
  expect(window.postMessage.mock.calls).toEqual([[ready, origin], [captured, origin]])
})

it.each([
  { name: "foreign page", pageOrigin: "http://127.0.0.1:3200", framed: false },
  { name: "same-origin frame", pageOrigin: origin, framed: true },
  { name: "opaque sandboxed frame", pageOrigin: "null", framed: true },
])("delivers only refusal replies to the $name", async ({ pageOrigin, framed }) => {
  const { window, handle, sendMessage } = await setup(pageOrigin, framed)
  sendMessage.mockResolvedValueOnce(ready).mockResolvedValueOnce(captured).mockResolvedValueOnce(refused)
  await handle({ source: window, data: hello })
  await handle({ source: window, data: capture })
  await handle({ source: window, data: capture })
  expect(sendMessage.mock.calls).toEqual([[hello], [capture], [capture]])
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(refused, pageOrigin === "null" ? "*" : pageOrigin)
})

it("suppresses malformed runtime replies and replies for a different request", async () => {
  const { window, handle, sendMessage } = await setup()
  sendMessage.mockResolvedValueOnce({ ...captured, dataUrl: "data:image/jpeg;base64,abc" })
    .mockResolvedValueOnce({ ...captured, id: "different" })
  await handle({ source: window, data: capture })
  await handle({ source: window, data: capture })
  expect(window.postMessage).not.toHaveBeenCalled()
})

it("reads the current setting before passing on successful replies", async () => {
  const { window, handle, sendMessage, storage } = await setup()
  await saveServerAddress(storage, "http://127.0.0.1:3200")
  sendMessage.mockResolvedValueOnce(captured).mockResolvedValueOnce(refused)
  await handle({ source: window, data: capture })
  await handle({ source: window, data: capture })
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(refused, origin)
})

it("reports relay errors only for allowed captures", async () => {
  const allowed = await setup()
  const foreign = await setup("http://127.0.0.1:3200")
  const error = "Extension reloaded"
  allowed.sendMessage.mockRejectedValue(new Error(error))
  foreign.sendMessage.mockRejectedValue(new Error(error))
  await allowed.handle({ source: allowed.window, data: hello })
  await allowed.handle({ source: allowed.window, data: capture })
  await foreign.handle({ source: foreign.window, data: capture })
  expect(allowed.window.postMessage).toHaveBeenCalledExactlyOnceWith(
    { reviewDesk: "capture-failed", id: capture.id, error }, origin,
  )
  expect(foreign.window.postMessage).not.toHaveBeenCalled()
})
