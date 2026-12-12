import { expect, it } from "vitest"
import {
  bridgeState,
  captureGeometry,
  captureErrorText,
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
  const captured = {
    reviewDesk: "captured",
    id: "a",
    dataUrl: "data:image/png;base64,AA",
    x: 0,
    y: 0,
    viewportWidth: 100,
  }
  for (const message of [
    { reviewDesk: "refused", id: "a", extra: true },
    { ...captured, extra: true },
    { reviewDesk: "refused", id: "a".repeat(101) },
    { ...captured, id: "a".repeat(101) },
    Object.assign(Object.create({ id: "a" }), { reviewDesk: "refused" }),
    Object.assign(Object.create({ x: 0 }), { ...captured, x: undefined }),
    { ...captured, viewportWidth: -1 },
    { ...captured, viewportWidth: NaN },
    { ...captured, dataUrl: "data:image/jpeg;base64,AA" },
    { reviewDesk: "ready", id: "a", version: 1 },
  ])
    expect(parseBridgeMessage(message)).toBeNull()
  const inherited = Object.create({ x: 0 })
  Object.assign(inherited, captured)
  delete inherited.x
  expect(parseBridgeMessage(inherited)).toBeNull()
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
  const box = { left: 10, top: 20, width: 100, height: 80 }
  const picture = { naturalWidth: 150, naturalHeight: 120 }
  for (const answer of [
    { x: -30, y: -40, viewportWidth: 100 },
    { x: 20, y: 20, viewportWidth: 100 },
  ]) {
    const result = captureGeometry(box, box, answer, picture)
    expect(result).not.toBeNull()
    if (!result) throw new Error("Missing crop")
    const scale = 1.5
    expect(result.cut.w * box.width).toBeCloseTo(result.crop.w / scale)
    expect(result.cut.h * box.height).toBeCloseTo(result.crop.h / scale)
    expect(result.cut.x * box.width).toBeCloseTo(
      result.crop.x / scale - box.left - answer.x
    )
    expect(result.cut.y * box.height).toBeCloseTo(
      result.crop.y / scale - box.top - answer.y
    )
    expect(result.width).toBeCloseTo(result.crop.w / scale)
    expect(result.height).toBeCloseTo(result.crop.h / scale)
  }
})

it("rejects empty crop or content box", () => {
  const box = { left: 10, top: 20, width: 100, height: 80 }
  const answer = { x: 0, y: 0, viewportWidth: 100 }
  const picture = { naturalWidth: 100, naturalHeight: 100 }
  expect(captureGeometry(box, { ...box, width: 0 }, answer, picture)).toBeNull()
  expect(
    captureGeometry(box, { ...box, height: 0 }, answer, picture)
  ).toBeNull()
  expect(captureGeometry({ ...box, width: 0 }, box, answer, picture)).toBeNull()
  expect(
    captureGeometry({ ...box, height: 0 }, box, answer, picture)
  ).toBeNull()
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
