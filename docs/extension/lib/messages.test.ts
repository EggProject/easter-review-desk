import { expect, test } from "vitest"
import {
  parseAppReply,
  parseAppRequest,
  parseFrameOffset,
  parseRuntimeReply,
  parseRuntimeRequest,
} from "./messages"

const runtimeOffset = {
  reviewDesk: "offset",
  id: "mark",
  x: -0.5,
  y: 2,
  viewportWidth: 1200,
}
const captured = {
  ...runtimeOffset,
  reviewDesk: "captured",
  dataUrl: "data:image/png;base64,abc",
}

test("validates the shape and direction of every message", () => {
  const id = "a".repeat(100)
  const hello = { reviewDesk: "hello", id }
  const capture = { reviewDesk: "capture", id }
  const offset = { reviewDesk: "offset", id, x: -0.5, y: 2 }
  const viewport = { ...offset, viewportWidth: 1200 }
  const replies = [
    { reviewDesk: "ready", id, version: "0.1.0" },
    { reviewDesk: "refused", id },
    {
      ...viewport,
      reviewDesk: "captured",
      dataUrl: "data:image/png;base64,abc",
    },
    { reviewDesk: "capture-failed", id, error: "offset" },
  ]

  expect(parseAppRequest(hello)).toEqual(hello)
  expect(parseAppRequest(capture)).toEqual(capture)
  expect(parseAppRequest({ ...hello, id: id + "a" })).toBeNull()
  expect(parseAppRequest({ ...hello, id: 1 })).toBeNull()
  expect(parseAppRequest({ kind: "hello", id })).toBeNull()
  expect(parseAppRequest({ ...hello, x: 0 })).toBeNull()
  expect(parseAppRequest(Object.create(hello))).toBeNull()
  expect(parseFrameOffset(offset)).toEqual(offset)
  expect(parseFrameOffset({ ...offset, x: Infinity })).toBeNull()
  expect(parseFrameOffset(viewport)).toBeNull()
  expect(parseRuntimeRequest(viewport)).toEqual(viewport)
  expect(parseRuntimeRequest(capture)).toEqual(capture)
  expect(parseRuntimeRequest(offset)).toBeNull()
  expect(parseRuntimeRequest({ ...viewport, viewportWidth: "1200" })).toBeNull()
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
  ["NaN x", { ...captured, x: NaN }],
  ["infinite viewport width", { ...captured, viewportWidth: Infinity }],
  ["zero viewport width", { ...captured, viewportWidth: 0 }],
  ["an extra key", { ...captured, extra: true }],
  [
    "a missing x",
    {
      id: captured.id,
      reviewDesk: "captured",
      y: 2,
      viewportWidth: 1200,
      dataUrl: captured.dataUrl,
    },
  ],
  ["a JPEG data URL", { ...captured, dataUrl: "data:image/jpeg;base64,abc" }],
])("rejects a captured reply with %s", (_, reply) => {
  expect(parseRuntimeReply(reply)).toBeNull()
})

test("rejects a runtime offset with an extra key", () => {
  expect(parseRuntimeRequest({ ...runtimeOffset, extra: true })).toBeNull()
})

test("rejects a runtime offset with zero viewport width", () => {
  expect(parseRuntimeRequest({ ...runtimeOffset, viewportWidth: 0 })).toBeNull()
})
