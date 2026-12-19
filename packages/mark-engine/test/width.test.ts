import { expect, it } from "vitest"
import { markConfig } from "../src/config.ts"
import { offeredWidth, sameWidth } from "../src/width.ts"

const { offeredWidthsPx, unmatchedWidthPx } = markConfig.test
const first = offeredWidthsPx[0]
const boundary = first - markConfig.geometry.widthTolerancePx

it("includes the width tolerance boundary and rejects the next pixel", () => {
  expect(sameWidth(boundary, first)).toBe(true)
  expect(sameWidth(boundary - 1, first)).toBe(false)
})

it("finds the first offered match", () => {
  expect(offeredWidth(boundary, offeredWidthsPx)).toBe(first)
  expect(offeredWidth(boundary, [first, boundary])).toBe(first)
  expect(offeredWidth(unmatchedWidthPx, offeredWidthsPx)).toBeUndefined()
})
