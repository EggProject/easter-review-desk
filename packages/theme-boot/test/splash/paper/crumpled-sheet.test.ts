import { expect, it } from "vitest"
import { isCrumpledSheet } from "../../../src/splash/paper/crumpled-sheet.ts"

const sheet = {
  width: 1.25, height: 0.8, points: new Float64Array(2), triangles: new Uint16Array(3), facets: new Uint16Array(1), edgeAcross: new Int32Array(3),
  positions: new Float32Array(3), shade: new Uint8Array(2), creases: new Uint8Array(1),
}

it("accepts what the worker sends", () => {
  expect(isCrumpledSheet(sheet)).toBe(true)
  expect(isCrumpledSheet(structuredClone(sheet))).toBe(true)
})

it("rejects every other message", () => {
  for (const value of [null, undefined, 1, "sheet", true, [], {}]) expect(isCrumpledSheet(value)).toBe(false)
  for (const name of Object.keys(sheet)) {
    const incomplete: Record<string, unknown> = { ...sheet }
    Reflect.deleteProperty(incomplete, name)
    expect(isCrumpledSheet(incomplete), `without ${name}`).toBe(false)
    for (const wrong of [null, undefined, "1", [1], new Float32Array(1).buffer]) expect(isCrumpledSheet({ ...sheet, [name]: wrong }), name).toBe(false)
  }
  expect(isCrumpledSheet({ ...sheet, positions: new Float64Array(3) })).toBe(false)
  expect(isCrumpledSheet({ ...sheet, triangles: new Int16Array(3) })).toBe(false)
})
