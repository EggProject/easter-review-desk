import { expect, test } from "vitest"
import {
  parseAppReply,
  parseAppRequest,
  parseFrameOffset,
  parseRuntimeReply,
  parseRuntimeRequest,
} from "./messages"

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
