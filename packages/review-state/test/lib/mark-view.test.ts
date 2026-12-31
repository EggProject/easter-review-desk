import { expect, it } from "vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { markControls, markerShape, pictureMarks } from "@easter-review-desk/review-state/lib/mark-view"

function marker(n: number, target: Partial<Marker>): Marker {
  return {
    id: String(n),
    n,
    author: "agent",
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    note: "",
    ...target,
  }
}

it("keeps picture marks in their original order", () => {
  const first = marker(5, {})
  const last = marker(1, {})
  expect(
    pictureMarks([
      first,
      marker(2, { anchor: { selector: "#title", text: "" } }),
      marker(3, { passage: { side: "before", start: 0, end: 1, quote: "a" } }),
      marker(4, { time: 0 }),
      last,
    ])
  ).toEqual([first, last])
})

it("returns no picture marks for an empty list or marks without a frame", () => {
  expect(pictureMarks([])).toEqual([])
  expect(pictureMarks([marker(1, { time: 0 })])).toEqual([])
})

const free = { showable: true, markable: true, visible: true, drawing: false }

it("lets a markable view draw and hide marks", () => {
  expect(markControls(free)).toEqual({ canDraw: true, canToggleVisible: true })
})

it("turns drawing off while the marks are hidden", () => {
  expect(markControls({ ...free, visible: false })).toEqual({
    canDraw: false,
    canToggleVisible: true,
  })
})

it("keeps the marks shown while one is drawn", () => {
  expect(markControls({ ...free, drawing: true })).toEqual({
    canDraw: true,
    canToggleVisible: false,
  })
})

it("turns both mark controls off in a view that shows no marks", () => {
  expect(markControls({ ...free, showable: false })).toEqual({
    canDraw: false,
    canToggleVisible: false,
  })
})

it("turns drawing off when the person may not add a mark", () => {
  expect(markControls({ ...free, markable: false })).toEqual({
    canDraw: false,
    canToggleVisible: true,
  })
})

it("draws a mark without a shape as a rectangle", () => {
  expect(markerShape({})).toBe("rect")
  expect(markerShape({ shape: "ellipse" })).toBe("ellipse")
  expect(markerShape({ shape: "rect" })).toBe("rect")
})
