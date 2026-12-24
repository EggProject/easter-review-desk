import { hypot } from "./math.ts"

export type Point = readonly [x: number, y: number, ...rest: number[]]

// Twice the area of the triangle a, b, c. Positive when c is on the left of the way from a to b.
export const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
export const distance = (a: Point, b: Point) => hypot(a[0] - b[0], a[1] - b[1])
