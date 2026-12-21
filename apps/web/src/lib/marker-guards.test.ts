import { expect, it } from "vitest"
import type { Marker } from "@easter-review-desk/contract/domain/mark"
import { isTimedMarker } from "./video-view"
import { isPassageMark } from "../components/review/text/text-review"

const marker: Marker = { id: "m", n: 1, author: "user", note: "", x: 0, y: 0, w: 0, h: 0 }

it("recognizes time zero and passage marks on either side", () => {
  expect(isTimedMarker(marker)).toBe(false)
  expect(isTimedMarker({ ...marker, time: 0 })).toBe(true)
  expect(isTimedMarker({ ...marker, time: 1 })).toBe(true)
  expect(isPassageMark(marker)).toBe(false)
  for (const side of ["before", "after"] as const) {
    expect(isPassageMark({ ...marker, passage: { side, start: 0, end: 1, quote: "a" } })).toBe(true)
  }
})
