import { config } from "../config"
import { expect, it } from "vitest"
import {
  defaultMarkColor,
  markColorClasses,
  markColors,
  markerColor,
} from "./mark-colors"

it("lists the mark colours in order with Hungarian names", () => {
  expect(markColors).toEqual([
    { color: "red", name: "Piros" },
    { color: "blue", name: "Kék" },
    { color: "green", name: "Zöld" },
    { color: "yellow", name: "Sárga" },
    { color: "purple", name: "Lila" },
  ])
})

it("defaults a marker without a colour to the configured colour", () => {
  expect(defaultMarkColor).toBe(config.marks.color)
  expect(markerColor({})).toBe(config.marks.color)
  expect(markerColor({ color: "red" })).toBe("red")
})

it("maps every colour to its outline, badge and swatch classes", () => {
  for (const { color } of markColors) {
    expect(markColorClasses[color]).toEqual({
      outline: `outline-mark-${color}`,
      border: `border-mark-${color}`,
      ring: `ring-mark-${color}`,
      badge: `bg-mark-${color} text-mark-${color}-foreground`,
      swatch: `bg-mark-${color}`,
    })
  }
})
