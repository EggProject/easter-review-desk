import { expect, test } from "vitest"
import { addFrameOffset } from "./offset"

test("adds the frame position, border, and computed padding to the child offset", () => {
  expect(
    addFrameOffset(
      { x: 8, y: -3 },
      { left: -12.5, top: 100.25 },
      { clientLeft: 2, clientTop: 4 },
      { paddingLeft: "1.5px", paddingTop: "6.25px" }
    )
  ).toEqual({ x: -1, y: 107.5 })
})
