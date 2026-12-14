import { expect, it } from "vitest"
import { offeredWidth, sameWidth } from "../src/width.ts"

it("treats page widths within one pixel as the same", () => {
  expect(sameWidth(389, 390)).toBe(true)
  expect(sameWidth(388, 390)).toBe(false)
})

it("finds the first offered width within one pixel", () => {
  expect(offeredWidth(389, [390, 768, 1280])).toBe(390)
  expect(offeredWidth(389, [390, 389])).toBe(390)
  expect(offeredWidth(500, [390, 768, 1280])).toBeUndefined()
})
