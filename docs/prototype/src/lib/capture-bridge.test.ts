import { expect, it } from "vitest"
import {
  bridgeState,
  cropOf,
  parseBridgeMessage,
  visibleBox,
} from "./capture-bridge"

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
  const captured = {
    reviewDesk: "captured",
    id: "a",
    dataUrl: "data:image/png;base64,AA",
    x: 0,
    y: 1,
    viewportWidth: 100,
  }
  expect(parseBridgeMessage(captured)).toEqual(captured)
  for (const invalid of [
    null,
    [],
    {},
    { ...captured, id: 1 },
    { ...captured, dataUrl: "x" },
    { ...captured, x: NaN },
    { ...captured, y: Infinity },
    { ...captured, viewportWidth: 0 },
    { reviewDesk: "ready", id: "a" },
    { reviewDesk: "capture-failed", id: "a" },
    { reviewDesk: "other", id: "a" },
  ])
    expect(parseBridgeMessage(invalid)).toBeNull()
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
it("scales offsets and clamps crops", () => {
  const box = { left: 10, top: 20, width: 100, height: 80 }
  expect(
    cropOf(
      box,
      { x: 0, y: 0, viewportWidth: 960 },
      { naturalWidth: 960, naturalHeight: 500 }
    )
  ).toEqual({ x: 10, y: 20, w: 100, h: 80 })
  expect(
    cropOf(
      box,
      { x: 5, y: 10, viewportWidth: 960 },
      { naturalWidth: 1440, naturalHeight: 1000 }
    )
  ).toEqual({ x: 23, y: 45, w: 150, h: 120 })
  expect(
    cropOf(
      box,
      { x: 0, y: 0, viewportWidth: 100 },
      { naturalWidth: 100, naturalHeight: 50 }
    )
  ).toEqual({ x: 10, y: 20, w: 90, h: 30 })
})
it("tracks hello answers and timeout", () => {
  expect(bridgeState("checking", "ready")).toBe("ready")
  expect(bridgeState("checking", "refused")).toBe("missing")
  expect(bridgeState("checking", "timeout")).toBe("missing")
  expect(bridgeState("missing", "ready")).toBe("ready")
  expect(bridgeState("ready", "timeout")).toBe("ready")
})
