import { expect, test } from "vitest"
import {
  parseAppReply,
  parseAppRequest,
  parseRuntimeReply,
  parseRuntimeRequest,
} from "./messages"

const captured = {
  reviewDesk: "captured",
  id: "mark",
  dataUrl: "data:image/png;base64,abc",
}

test("validates the shape and direction of every message", () => {
  const id = "a".repeat(100)
  const hello = { reviewDesk: "hello", id }
  const capture = { reviewDesk: "capture", id }
  const replies = [
    { reviewDesk: "ready", id, version: "0.1.0" },
    { reviewDesk: "refused", id },
    {
      id,
      reviewDesk: "captured",
      dataUrl: "data:image/png;base64,abc",
    },
    { reviewDesk: "capture-failed", id, error: "inactive" },
  ]

  expect(parseAppRequest(hello)).toEqual(hello)
  expect(parseAppRequest(capture)).toEqual(capture)
  expect(parseAppRequest({ ...hello, id: id + "a" })).toBeNull()
  expect(parseAppRequest({ ...hello, id: 1 })).toBeNull()
  expect(parseAppRequest({ kind: "hello", id })).toBeNull()
  expect(parseAppRequest({ ...hello, x: 0 })).toBeNull()
  expect(parseAppRequest(Object.create(hello))).toBeNull()
  expect(parseRuntimeRequest(capture)).toEqual(capture)
  for (const reply of replies) {
    expect(parseAppReply(reply)).toEqual(reply)
    expect(parseRuntimeReply(reply)).toEqual(reply)
    expect(parseAppRequest(reply)).toBeNull()
    expect(parseRuntimeReply({ ...reply, id: 1 })).toBeNull()
  }
  expect(parseRuntimeReply({ ...replies[0], version: 1 })).toBeNull()
  expect(parseRuntimeReply({ ...replies[1], version: "0.1.0" })).toBeNull()
  expect(parseRuntimeReply({ ...replies[2], dataUrl: 1 })).toBeNull()
  expect(parseRuntimeReply({ ...replies[3], error: 1 })).toBeNull()
})

test("rejects app requests with the correct own keys on a class instance", () => {
  class Hello {
    reviewDesk = "hello"
    id = "hello"
  }
  expect(parseAppRequest(new Hello())).toBeNull()
})

test.each([
  ["an extra x", { ...captured, x: 0 }],
  ["an extra key", { ...captured, extra: true }],
  ["a JPEG data URL", { ...captured, dataUrl: "data:image/jpeg;base64,abc" }],
])("rejects a captured reply with %s", (_, reply) => {
  expect(parseRuntimeReply(reply)).toBeNull()
})
