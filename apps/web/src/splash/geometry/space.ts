import { hypot, sqrt } from "./math.ts"

export type Vector = readonly [x: number, y: number, z: number]

export const add = (a: Vector, b: Vector, share = 1): Vector => [a[0] + b[0] * share, a[1] + b[1] * share, a[2] + b[2] * share]
export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const unit = (a: Vector): Vector => {
  const length = hypot(...a) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}
export const lengthOf = (x: number, y: number, z: number) => sqrt(x * x + y * y + z * z)

// The normal of a triangle and its two sides from the first corner, into `out`: nine numbers, so that hot loops make no
// objects. a, b and c are places in the flat [x, y, z, ...] list. Returns the squared length of the normal.
export function normalOf(places: Float32Array, a: number, b: number, c: number, out: Float64Array) {
  const x = places[a] ?? 0, y = places[a + 1] ?? 0, z = places[a + 2] ?? 0
  const ux = out[3] = (places[b] ?? 0) - x, uy = out[4] = (places[b + 1] ?? 0) - y, uz = out[5] = (places[b + 2] ?? 0) - z
  const vx = out[6] = (places[c] ?? 0) - x, vy = out[7] = (places[c + 1] ?? 0) - y, vz = out[8] = (places[c + 2] ?? 0) - z
  const nx = out[0] = uy * vz - uz * vy, ny = out[1] = uz * vx - ux * vz, nz = out[2] = ux * vy - uy * vx
  return nx * nx + ny * ny + nz * nz
}
