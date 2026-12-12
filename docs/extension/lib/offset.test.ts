import { expect, test } from "vitest"
import { addFrameOffset } from "./offset"

test("adds the frame position and border to the child offset", () => {
  expect(
    addFrameOffset(
      { x: 8, y: -3 },
      { left: -12.5, top: 100.25 },
      { clientLeft: 2, clientTop: 4 }
    )
  ).toEqual({ x: -2.5, y: 101.25 })
})
