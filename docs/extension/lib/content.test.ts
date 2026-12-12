import { expect, test, vi } from "vitest"
import { createContentHandler } from "./content"
import type { RuntimeRequest } from "./messages"

const origin = "https://localhost:3000"
const capture = { reviewDesk: "capture", id: "mark" }
const hello = { reviewDesk: "hello", id: "hello" }
const offset = { reviewDesk: "offset", id: capture.id, x: 0, y: 0 }

class FakeWindow {
  top: unknown = this
  postMessage = vi.fn()
  parent = { postMessage: vi.fn() }
  frames = [
    {
      contentWindow: {},
      getBoundingClientRect: () => ({ left: -12, top: 21.5 }),
      clientLeft: 2,
      clientTop: 3,
    },
  ]
  document = { querySelectorAll: vi.fn(() => this.frames) }
  getComputedStyle = vi.fn(() => ({ paddingLeft: "1.5px", paddingTop: "4px" }))
  innerWidth = 1280

  constructor(public location = { origin }) {}
}

function setup(window = new FakeWindow()) {
  const sendMessage = vi.fn<(message: RuntimeRequest) => Promise<unknown>>()
  const handle = createContentHandler(window, { sendMessage })
  return { window, handle, sendMessage }
}

test("relays only its own app requests and starts top-frame offsets first", async () => {
  const { window, handle, sendMessage } = setup()
  const reply = {
    reviewDesk: "captured",
    id: capture.id,
    x: 0,
    y: 0,
    viewportWidth: window.innerWidth,
    dataUrl: "data:image/png;base64,abc",
  }
  sendMessage.mockResolvedValueOnce(true).mockResolvedValueOnce(reply)
  await handle({ source: window.parent, data: capture })
  await handle({ source: window, data: { reviewDesk: "ready", id: hello.id } })
  expect(sendMessage).not.toHaveBeenCalled()
  await handle({ source: window, data: capture })
  expect(sendMessage.mock.calls).toEqual([
    [{ ...offset, viewportWidth: window.innerWidth }],
    [capture],
  ])
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(reply, origin)
  const ready = { reviewDesk: "ready", id: hello.id, version: "0.1.0" }
  sendMessage.mockResolvedValueOnce(ready)
  await handle({ source: window, data: hello })
  expect(sendMessage.mock.calls).toHaveLength(3)
  expect(sendMessage).toHaveBeenLastCalledWith(hello)
  expect(window.postMessage).toHaveBeenLastCalledWith(ready, origin)
})

test("posts the capture reply even when sending the offset fails", async () => {
  const { window, handle, sendMessage } = setup()
  const reply = {
    reviewDesk: "captured",
    id: capture.id,
    x: 0,
    y: 0,
    viewportWidth: window.innerWidth,
    dataUrl: "data:image/png;base64,abc",
  }
  sendMessage.mockRejectedValueOnce(new Error("Offset send failed"))
  sendMessage.mockResolvedValueOnce(reply)
  await handle({ source: window, data: capture })
  expect(sendMessage.mock.calls).toEqual([
    [{ ...offset, viewportWidth: window.innerWidth }],
    [capture],
  ])
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(reply, origin)
})

test("forwards a nested app offset through each matching parent frame", async () => {
  const child = setup()
  const parent = setup(new FakeWindow({ origin: "https://example.com" }))
  const top = setup(new FakeWindow({ origin: "https://example.net" }))
  child.window.top = top.window
  parent.window.top = top.window
  const parentFrame = parent.window.frames[0]!
  const topFrame = top.window.frames[0]!
  parentFrame.contentWindow = child.window
  topFrame.contentWindow = parent.window

  await child.handle({ source: child.window, data: capture })
  expect(child.window.parent.postMessage).toHaveBeenCalledExactlyOnceWith(
    offset,
    "*"
  )
  expect(child.sendMessage.mock.calls).toEqual([[capture]])

  await parent.handle({ source: {}, data: offset })
  expect(parent.window.parent.postMessage).not.toHaveBeenCalled()
  await parent.handle({ source: child.window, data: offset })
  const parentOffset = { ...offset, x: -8.5, y: 28.5 }
  expect(parent.window.parent.postMessage).toHaveBeenCalledExactlyOnceWith(
    parentOffset,
    "*"
  )
  expect(parent.sendMessage).not.toHaveBeenCalled()

  await top.handle({ source: parent.window, data: parentOffset })
  expect(top.sendMessage).toHaveBeenCalledExactlyOnceWith({
    ...offset,
    x: -17,
    y: 57,
    viewportWidth: top.window.innerWidth,
  })
  expect(top.window.document.querySelectorAll).toHaveBeenCalledWith(
    "iframe, frame"
  )
})

test("posts refusals to the opaque window itself without starting an offset", async () => {
  const { window, handle, sendMessage } = setup(
    new FakeWindow({ origin: "null" })
  )
  const reply = { reviewDesk: "refused", id: capture.id }
  sendMessage.mockResolvedValueOnce(reply).mockResolvedValueOnce({
    reviewDesk: "ready",
    id: hello.id,
    version: "0.1.0",
  })
  await handle({ source: window, data: capture })
  await handle({ source: window, data: hello })
  expect(sendMessage.mock.calls).toEqual([[capture], [hello]])
  expect(window.parent.postMessage).not.toHaveBeenCalled()
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(reply, "*")
})

test("reports relay errors for allowed captures and leaves failed hellos silent", async () => {
  const { window, handle, sendMessage } = setup()
  sendMessage.mockRejectedValue(new Error("Extension reloaded"))
  await handle({ source: window, data: hello })
  expect(window.postMessage).not.toHaveBeenCalled()
  await handle({ source: window, data: capture })
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(
    {
      reviewDesk: "capture-failed",
      id: capture.id,
      error: "Extension reloaded",
    },
    origin
  )
})
