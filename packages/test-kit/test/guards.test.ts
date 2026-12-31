import { expect, it } from "@effect/vitest"
import {
  isNonArrayRecord, isNumber, isNumberArray, isRecord, isServeLine, isString, isStringArray, isUrlLine,
} from "@easter-review-desk/browser-harness/guards"

it("distinguishes objects from primitives and optionally excludes arrays", () => {
  for (const value of [undefined, null, false, 0, ""]) {
    expect(isRecord(value)).toBe(false)
    expect(isNonArrayRecord(value)).toBe(false)
  }
  expect(isRecord({})).toBe(true)
  expect(isRecord([])).toBe(true)
  expect(isNonArrayRecord({})).toBe(true)
  expect(isNonArrayRecord([])).toBe(false)
})

it("accepts only strings or numbers and homogeneous arrays of them", () => {
  for (const value of [undefined, null, false, {}]) {
    expect(isNumber(value)).toBe(false)
    expect(isString(value)).toBe(false)
  }
  expect(isNumber(0)).toBe(true)
  expect(isNumber(NaN)).toBe(true)
  expect(isNumber("1")).toBe(false)
  expect(isString("")).toBe(true)
  expect(isString(1)).toBe(false)
  for (const value of [undefined, null, 0, "", {}, [1, "2"]]) {
    expect(isNumberArray(value)).toBe(false)
    expect(isStringArray(value)).toBe(false)
  }
  expect(isNumberArray([])).toBe(true)
  expect(isStringArray([])).toBe(true)
  expect(isNumberArray([1, 2])).toBe(true)
  expect(isStringArray(["", "a"])).toBe(true)
})

it("requires a string URL and preserves enumerable field semantics for service output", () => {
  for (const value of [undefined, null, 1, {}, { url: 1 }]) {
    expect(isServeLine(value)).toBe(false)
    expect(isUrlLine(value)).toBe(false)
  }
  expect(isServeLine({ url: "", extra: 1 })).toBe(true)
  expect(isUrlLine({ url: "" })).toBe(true)
  const hidden = Object.defineProperty({}, "url", { value: "" })
  expect(isServeLine(hidden)).toBe(false)
  expect(isUrlLine(hidden)).toBe(true)
})
