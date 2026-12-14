import { expect, it } from "@effect/vitest"
import { dragBox, markText } from "../../../lib/live/capture/mark.ts"

it("treats a pointer that moved less than six pixels as a click", () => {
  expect(dragBox({ x: 10, y: 10 }, { x: 10, y: 10 })).toBeNull()
  expect(dragBox({ x: 10, y: 10 }, { x: 13, y: 14 })).toBeNull()
  expect(dragBox({ x: 10, y: 10 }, { x: 16, y: 10 })).toEqual({ left: 10, top: 10, width: 6, height: 0 })
})

it("normalizes a drag in every direction with its signed width and height", () => {
  expect(dragBox({ x: 100, y: 80 }, { x: 40, y: 20 })).toEqual({ left: 40, top: 20, width: 60, height: 60 })
  expect(dragBox({ x: 40, y: 20 }, { x: 100, y: 80 })).toEqual({ left: 40, top: 20, width: 60, height: 60 })
  expect(dragBox({ x: 40, y: 80 }, { x: 100, y: 20 })).toEqual({ left: 40, top: 20, width: 60, height: 60 })
})

it("keeps the text of a mark on one line and within two hundred characters", () => {
  expect(markText(undefined)).toBe("")
  expect(markText("  a\n\t b   c ")).toBe(" a b c ")
  expect(markText("a".repeat(250))).toBe("a".repeat(200))
})
