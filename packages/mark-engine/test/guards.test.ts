import { expect, it } from "@effect/vitest"
import { integer, record, widths } from "../src/config.ts"
import { incoming, rect } from "../src/frame-marks.ts"
import { isColor } from "../src/page-marks.ts"

it("recognizes records, bounded safe integers and distinct positive widths", () => {
  for (const value of [undefined, null, "1", false]) {
    expect(record(value)).toBe(false)
    expect(integer(value, 1)).toBe(false)
    expect(widths(value)).toBe(false)
  }
  expect(record([])).toBe(false)
  expect(record({})).toBe(true)
  expect(integer(1, 1, 2)).toBe(true)
  expect(integer(2, 1, 2)).toBe(true)
  for (const n of [0, 3, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) expect(integer(n, 1, 2)).toBe(false)
  expect(widths([1])).toBe(true)
  expect(widths([1, 2])).toBe(true)
  for (const value of [1, [], [1, 1], [1, 0], ["1"], [1.5], Array(1)]) expect(widths(value)).toBe(false)
})

it("accepts only palette names", () => {
  for (const color of ["red", "blue", "green", "yellow", "purple"]) expect(isColor(color)).toBe(true)
  for (const color of ["", "toString", "pink"]) expect(isColor(color)).toBe(false)
})

const box = { x: 0, y: 1, w: 2, h: 3 }
const draft = { ...box, selector: "" }
const mark = { ...draft, id: "", n: 1, selected: true }
const message = { desk: "marks", visible: true, draft, marks: [mark] }

it("checks each finite coordinate and every mark and draft field", () => {
  expect(rect(box)).toBe(true)
  for (const value of [undefined, null, 1, [], {}]) expect(rect(value)).toBe(false)
  for (const key of Object.keys(box)) {
    for (const value of [undefined, "1", Infinity, NaN]) {
      const bad = { ...box, [key]: value }
      expect(rect(bad)).toBe(false)
      expect(incoming({ ...message, draft: { ...draft, ...bad } })).toBe(false)
    }
  }
  expect(incoming(message)).toBe(true)
  expect(incoming({ ...message, draft: null, marks: [] })).toBe(true)
  expect(incoming({ ...message, marks: [{ ...mark, color: "red" }] })).toBe(true)
  for (const key of Object.keys(mark)) {
    for (const value of [undefined, null]) {
      expect(incoming({ ...message, marks: [mark, { ...mark, [key]: value }] })).toBe(false)
    }
  }
  for (const change of [
    { draft: undefined }, { draft: box }, { draft: { ...box, selector: 1 } }, { marks: undefined },
    { marks: {} }, { marks: [null] }, { marks: [{ ...mark, color: 1 }] }, { visible: undefined }, { visible: 1 },
  ]) expect(incoming({ ...message, ...change })).toBe(false)
})

it("dispatches only recognized frame messages", () => {
  expect(incoming({ desk: "mode", picking: false })).toBe(true)
  expect(incoming({ desk: "reveal", id: "" })).toBe(true)
  for (const value of [undefined, null, 0, {}, { desk: "other" }, { desk: 1 },
    { desk: "mode" }, { desk: "mode", picking: 0 }, { desk: "reveal" }, { desk: "reveal", id: 1 },
  ]) expect(incoming(value)).toBe(false)
})
