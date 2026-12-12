import { expect, test, vi } from "vitest"
import { createContentHandler } from "./content"
import type { RuntimeRequest } from "./messages"

const origin = "https://localhost:3000"
const capture = { reviewDesk: "capture", id: "mark" }
const hello = { reviewDesk: "hello", id: "hello" }

class FakeWindow {
  postMessage = vi.fn()
  location = { origin }
  origin: string
  constructor(documentOrigin = origin) {
    this.origin = documentOrigin
  }
}

function setup(window = new FakeWindow()) {
  const sendMessage = vi.fn<(message: RuntimeRequest) => Promise<unknown>>()
  const handle = createContentHandler(window, { sendMessage })
  return { window, handle, sendMessage }
}

test("relays only its own app requests", async () => {
  const { window, handle, sendMessage } = setup()
  const reply = {
    reviewDesk: "captured",
    id: capture.id,
    dataUrl: "data:image/png;base64,abc",
  }
  sendMessage.mockResolvedValueOnce(reply)
  await handle({ source: {}, data: capture })
  await handle({ source: window, data: { reviewDesk: "ready", id: hello.id } })
  expect(sendMessage).not.toHaveBeenCalled()
  await handle({ source: window, data: capture })
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith(capture)
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(reply, origin)
})

test("posts refusal to an opaque document", async () => {
  const { window, handle, sendMessage } = setup(new FakeWindow("null"))
  const reply = { reviewDesk: "refused", id: hello.id }
  sendMessage.mockResolvedValueOnce(reply)
  await handle({ source: window, data: hello })
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(reply, "*")
})

test.each([
  {
    request: hello,
    reply: { reviewDesk: "ready", id: hello.id, version: "0.1.0" },
  },
  {
    request: capture,
    reply: {
      reviewDesk: "captured",
      id: capture.id,
      dataUrl: "data:image/png;base64,abc",
    },
  },
])(
  "suppresses a $reply.reviewDesk reply on a disallowed origin",
  async ({ request, reply }) => {
    const { window, handle, sendMessage } = setup(
      new FakeWindow("https://example.com")
    )
    sendMessage.mockResolvedValueOnce(reply)
    await handle({ source: window, data: request })
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(request)
    expect(window.postMessage).not.toHaveBeenCalled()
  }
)

test("leaves failed captures from disallowed origins silent", async () => {
  const { window, handle, sendMessage } = setup(
    new FakeWindow("https://example.com")
  )
  sendMessage.mockRejectedValue(new Error("Extension reloaded"))
  await handle({ source: window, data: capture })
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith(capture)
  expect(window.postMessage).not.toHaveBeenCalled()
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
