import { expect, it } from "vitest"
import { measureBall } from "../../../src/splash/flight/ball.ts"
import { isCrumpledSheet } from "../../../src/splash/paper/crumpled-sheet.ts"
import { simulate } from "../../../src/splash/paper/simulate.ts"

// The real settings take seconds of processor time, so the cases share one run of every shape.
const crumple = (aspect: number) => ({ aspect, sheet: simulate(aspect) })
const crumpled = [crumple(0.46), crumple(1.6), crumple(2.37)], again = crumple(0.46)

it("crumples the same shape into the same ball every time", () => {
  expect(again.sheet).toStrictEqual(crumpled[0]?.sheet)
  expect(again.sheet).not.toStrictEqual(crumpled[1]?.sheet)
})

it.each(crumpled)("crumples a sheet with the ratio $aspect into a tight ball", ({ aspect, sheet }) => {
  expect(isCrumpledSheet(sheet)).toBe(true)
  expect(sheet.width / sheet.height).toBeCloseTo(aspect)
  expect(sheet.width * sheet.height).toBeCloseTo(1)
  expect([sheet.points, sheet.positions].every(list => list.every(Number.isFinite))).toBe(true)
  const size = sheet.points.length / 2 * 3
  expect(sheet.triangles.every(particle => particle < size / 3)).toBe(true)
  // It starts as the flat sheet and ends as the ball.
  expect(sheet.positions.subarray(0, size).every((value, index) => index % 3 !== 2 || value === 0)).toBe(true)
  const { radius } = measureBall(sheet.positions.subarray(-size))
  expect(radius).toBeGreaterThan(0.12)
  expect(radius).toBeLessThan(0.2)
})
