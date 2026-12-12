import { expect, it } from "vitest"
import {
  bridgeState,
  bridgeTargetOrigin,
  captureGeometry,
  captureErrorText,
  cropOf,
  isOwnBridgeEvent,
  parseBridgeMessage,
  routeBridgeMessage,
  visibleBox,
} from "./capture-bridge"

const loopback = "http://127.0.0.1:4173"
const ownWindow = {}
const captured = {
  reviewDesk: "captured",
  id: "a",
  dataUrl: "data:image/png;base64,AA",
}

it("routes ready for the hello request", () => {
  const message = { reviewDesk: "ready" as const, id: "hello", version: "1" }
  expect(routeBridgeMessage(message, "hello")).toEqual({
    hello: "ready",
    request: undefined,
  })
})

it("routes refused for the hello request", () => {
  const message = { reviewDesk: "refused" as const, id: "hello" }
  expect(routeBridgeMessage(message, "hello")).toEqual({
    hello: "refused",
    request: message,
  })
})

it("ignores ready for another request", () => {
  const message = { reviewDesk: "ready" as const, id: "other", version: "1" }
  expect(routeBridgeMessage(message, "hello")).toEqual({
    hello: undefined,
    request: undefined,
  })
})

it("routes refused for another request without changing hello", () => {
  const message = { reviewDesk: "refused" as const, id: "other" }
  expect(routeBridgeMessage(message, "hello")).toEqual({
    hello: undefined,
    request: message,
  })
})

it("routes captured to request bookkeeping", () => {
  const message = {
    reviewDesk: "captured" as const,
    id: "hello",
    dataUrl: "picture",
  }
  expect(routeBridgeMessage(message, "hello")).toEqual({
    hello: undefined,
    request: message,
  })
})

it("routes capture failure to request bookkeeping", () => {
  const message = {
    reviewDesk: "capture-failed" as const,
    id: "hello",
    error: "busy",
  }
  expect(routeBridgeMessage(message, "hello")).toEqual({
    hello: undefined,
    request: message,
  })
})

it("targets an opaque document with a wildcard", () => {
  expect(bridgeTargetOrigin("null")).toBe("*")
})

it("targets a loopback document by its origin", () => {
  expect(bridgeTargetOrigin(loopback)).toBe(loopback)
})

it("drops a bridge event from another source", () => {
  expect(
    isOwnBridgeEvent({ source: {}, origin: loopback }, ownWindow, loopback)
  ).toBe(false)
})

it("drops a bridge event from another origin", () => {
  const event = { source: ownWindow, origin: loopback }
  expect(isOwnBridgeEvent(event, ownWindow, "null")).toBe(false)
})

it("accepts a bridge event from its own opaque document", () => {
  const event = { source: ownWindow, origin: "null" }
  expect(isOwnBridgeEvent(event, ownWindow, "null")).toBe(true)
})

it("validates extension messages", () => {
  expect(
    parseBridgeMessage({ reviewDesk: "ready", id: "a", version: "1" })
  ).toEqual({ reviewDesk: "ready", id: "a", version: "1" })
  expect(parseBridgeMessage({ reviewDesk: "refused", id: "a" })).toEqual({
    reviewDesk: "refused",
    id: "a",
  })
  expect(
    parseBridgeMessage({
      reviewDesk: "capture-failed",
      id: "a",
      error: "failure",
    })
  ).toEqual({ reviewDesk: "capture-failed", id: "a", error: "failure" })
  expect(parseBridgeMessage(captured)).toEqual(captured)
  for (const invalid of [
    null,
    [],
    {},
    { ...captured, id: 1 },
    { ...captured, dataUrl: "x" },
    { reviewDesk: "ready", id: "a" },
    { reviewDesk: "capture-failed", id: "a" },
    { reviewDesk: "other", id: "a" },
  ])
    expect(parseBridgeMessage(invalid)).toBeNull()
})

it("rejects a captured answer carrying old geometry fields", () => {
  for (const extra of [{ x: 0 }, { y: 1 }, { viewportWidth: 100 }]) {
    expect(parseBridgeMessage({ ...captured, ...extra })).toBeNull()
  }
})

it("intersects clipping boxes", () => {
  const box = { left: 10, top: 10, width: 100, height: 100 }
  expect(visibleBox(box, [])).toEqual(box)
  expect(
    visibleBox(box, [{ left: 50, top: 0, width: 100, height: 200 }])
  ).toEqual({ left: 50, top: 10, width: 60, height: 100 })
  expect(
    visibleBox(box, [{ left: 150, top: 0, width: 20, height: 200 }]).width
  ).toBe(0)
})
it("scales and clamps crops to the picture bounds", () => {
  const box = { left: 10, top: 20, width: 100, height: 80 }
  expect(cropOf(box, 960, { naturalWidth: 960, naturalHeight: 500 })).toEqual({
    x: 10,
    y: 20,
    w: 100,
    h: 80,
  })
  expect(cropOf(box, 960, { naturalWidth: 1440, naturalHeight: 1000 })).toEqual(
    { x: 15, y: 30, w: 150, h: 120 }
  )
  expect(cropOf(box, 100, { naturalWidth: 100, naturalHeight: 50 })).toEqual({
    x: 10,
    y: 20,
    w: 90,
    h: 30,
  })
})

it("rounds crop edges at half picture pixels up", () => {
  const box = { left: 15, top: 20, width: 19, height: 11 }
  expect(cropOf(box, 100, { naturalWidth: 150, naturalHeight: 120 })).toEqual({
    x: 23,
    y: 30,
    w: 28,
    h: 17,
  })
})
it("tracks hello answers and timeout", () => {
  expect(bridgeState("checking", "ready")).toBe("ready")
  expect(bridgeState("checking", "refused")).toBe("refused")
  expect(bridgeState("checking", "timeout")).toBe("missing")
  expect(bridgeState("missing", "ready")).toBe("ready")
  expect(bridgeState("ready", "timeout")).toBe("ready")
})

it("retains refusal until ready", () => {
  expect(bridgeState("missing", "refused")).toBe("refused")
  expect(bridgeState("refused", "timeout")).toBe("refused")
  expect(bridgeState("refused", "ready")).toBe("ready")
})

it("rejects malformed envelopes", () => {
  for (const message of [
    { reviewDesk: "refused", id: "a", extra: true },
    { ...captured, extra: true },
    { reviewDesk: "refused", id: "a".repeat(101) },
    { ...captured, id: "a".repeat(101) },
    Object.assign(Object.create({ id: "a" }), { reviewDesk: "refused" }),
    { ...captured, dataUrl: "data:image/jpeg;base64,AA" },
    { reviewDesk: "ready", id: "a", version: 1 },
  ])
    expect(parseBridgeMessage(message)).toBeNull()
})

it("clips vertically and through multiple boxes", () => {
  const box = { left: 10, top: 10, width: 100, height: 100 }
  expect(
    visibleBox(box, [{ left: 0, top: 20, width: 200, height: 60 }])
  ).toEqual({ left: 10, top: 20, width: 100, height: 60 })
  expect(
    visibleBox(box, [
      { left: 20, top: 0, width: 70, height: 200 },
      { left: 0, top: 30, width: 200, height: 50 },
    ])
  ).toEqual({ left: 20, top: 30, width: 70, height: 50 })
  expect(visibleBox({ ...box, height: 0 }, [])).toEqual({ ...box, height: 0 })
})

it("keeps clamped crop and outline aligned", () => {
  const box = { left: -20, top: -20, width: 160, height: 160 }
  const picture = { naturalWidth: 150, naturalHeight: 120 }
  expect(captureGeometry(box, box, 100, picture)).toEqual({
    crop: { x: 0, y: 0, w: 150, h: 120 },
    width: 100,
    height: 80,
    cut: { x: 0.125, y: 0.125, w: 0.625, h: 0.5 },
  })
})

it("maps a smaller visible box back to its frame at scale 1.5", () => {
  const box = { left: 10, top: 20, width: 80, height: 40 }
  const visible = { left: 30, top: 30, width: 40, height: 20 }
  const picture = { naturalWidth: 150, naturalHeight: 120 }
  expect(captureGeometry(box, visible, 100, picture)).toEqual({
    crop: { x: 45, y: 45, w: 60, h: 30 },
    width: 40,
    height: 20,
    cut: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
  })
})

it("produces a zero width crop outside the picture", () => {
  const box = { left: 120, top: 20, width: 40, height: 30 }
  const picture = { naturalWidth: 100, naturalHeight: 100 }
  expect(cropOf(box, 100, picture)).toEqual({ x: 100, y: 20, w: 0, h: 30 })
  expect(captureGeometry(box, box, 100, picture)).toBeNull()
})

it("rejects empty crop or content box", () => {
  const box = { left: 10, top: 20, width: 100, height: 80 }
  const picture = { naturalWidth: 100, naturalHeight: 100 }
  expect(captureGeometry(box, { ...box, width: 0 }, 100, picture)).toBeNull()
  expect(captureGeometry(box, { ...box, height: 0 }, 100, picture)).toBeNull()
  expect(captureGeometry({ ...box, width: 0 }, box, 100, picture)).toBeNull()
  expect(captureGeometry({ ...box, height: 0 }, box, 100, picture)).toBeNull()
})

it("translates capture failures", () => {
  const messages = {
    timeout: "A bővítmény nem válaszolt időben.",
    refused: "A bővítmény ezt a címet nem szolgálja ki.",
    empty: "A keretből most semmi nem látszik a képernyőn.",
    image: "A képet nem sikerült feldolgozni.",
    inactive: "A kép csak akkor készül el, ha ez a fül van elöl.",
    busy: "Túl sok kép készül egyszerre. Próbáld újra.",
    other: "A böngésző nem adott képet.",
  }
  for (const [code, text] of Object.entries(messages))
    expect(captureErrorText(code)).toBe(text)
})
