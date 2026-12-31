import { MarkColor } from "@easter-review-desk/domain-schemas/mark"
import { expect, it } from "@effect/vitest"
import input from "@easter-review-desk/mark-drawing/config.json"
import { decodePalette, isColor, isPalette, isTone, palette } from "@easter-review-desk/mark-drawing/palette"

const tone = input.palette.red
const primitives = [null, undefined, 0, 1, true, "", "oklch(1 0 0)", Symbol("tone"), 1n]

it("accepts an oklch value and foreground, with percentages and an alpha", () => {
  expect(isTone(tone)).toBe(true)
  for (const value of ["oklch(1 0 0)", "oklch(50% 0.1 20)", "oklch(0.5 40% 20 / 0.5)", "oklch(0.5 0.1 20 / 50%)"])
    expect(isTone({ value, foreground: value })).toBe(true)
})

it("rejects every other tone shape", () => {
  for (const value of [...primitives, [], [tone.value, tone.foreground], {}]) expect(isTone(value)).toBe(false)
  expect(isTone({ value: tone.value })).toBe(false)
  expect(isTone({ foreground: tone.foreground })).toBe(false)
  expect(isTone({ ...tone, typo: tone.value })).toBe(false)
  for (const key of ["value", "foreground"]) {
    const masked = { ...tone, typo: tone.value }
    Object.defineProperty(masked, key, { enumerable: false })
    expect(isTone(masked)).toBe(false)
  }
  for (const wrong of [null, undefined, 1, true, {}, [], "", "red", "#ff0000", "rgb(0 0 0)", "oklch()",
    "oklch(1 0)", "oklch(1 0 0 0)", "oklch(1, 0, 0)", "oklch(1 0 0);color:red", " oklch(1 0 0)", "oklch(a 0 0)",
    "oklch(1 0 0 / )", "OKLCH(1 0 0)"]) {
    expect(isTone({ ...tone, value: wrong })).toBe(false)
    expect(isTone({ ...tone, foreground: wrong })).toBe(false)
  }
})

it("accepts exactly the contract colour names, each with a valid tone", () => {
  expect(isPalette(input.palette)).toBe(true)
  expect(Object.keys(input.palette).sort()).toEqual([...MarkColor.literals].sort())
  for (const value of [...primitives, [], Object.values(input.palette), {}]) expect(isPalette(value)).toBe(false)
  for (const color of MarkColor.literals) {
    const missing = { ...input.palette }
    Reflect.deleteProperty(missing, color)
    expect(isPalette(missing)).toBe(false)
    const masked = { ...input.palette, pink: tone }
    Object.defineProperty(masked, color, { enumerable: false })
    expect(isPalette(masked)).toBe(false)
    for (const wrong of [null, undefined, "", tone.value, [], {}, { ...tone, value: "red" }, { value: tone.value }])
      expect(isPalette({ ...input.palette, [color]: wrong })).toBe(false)
  }
  for (const extra of ["pink", "toString", "__proto__", ""]) {
    const wider = { ...input.palette }
    Object.defineProperty(wider, extra, { value: tone, enumerable: true })
    expect(isPalette(wider)).toBe(false)
  }
})

it("decodes a frozen copy and throws on an invalid palette", () => {
  const decoded = decodePalette(input.palette)
  expect(decoded).toEqual(input.palette)
  expect(decoded).not.toBe(input.palette)
  for (const part of [decoded, ...Object.values(decoded)]) expect(Object.isFrozen(part)).toBe(true)
  expect(palette).toEqual(input.palette)
  for (const value of [null, {}, { ...input.palette, red: null }])
    expect(() => decodePalette(value)).toThrow("Invalid mark-engine palette")
})

it("recognizes exactly the palette names as colours", () => {
  for (const color of MarkColor.literals) expect(isColor(color)).toBe(true)
  for (const color of ["", "toString", "constructor", "__proto__", "hasOwnProperty", "pink", "Red", "red "])
    expect(isColor(color)).toBe(false)
})
