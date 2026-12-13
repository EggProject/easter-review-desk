import { expect, it } from "vitest"
import { defaultMarkColor, markColors, markerColor } from "./mark-colors"

it("lists the mark colours in order with Hungarian names", () => {
  expect(markColors).toEqual([
    { color: "red", name: "Piros" },
    { color: "blue", name: "Kék" },
    { color: "green", name: "Zöld" },
    { color: "yellow", name: "Sárga" },
    { color: "purple", name: "Lila" },
  ])
})

it("defaults a marker without a colour to blue", () => {
  expect(defaultMarkColor).toBe("blue")
  expect(markerColor({})).toBe("blue")
  expect(markerColor({ color: "red" })).toBe("red")
})
