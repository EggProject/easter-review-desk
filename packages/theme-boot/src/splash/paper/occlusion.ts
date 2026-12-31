import { abs, exp, floor, sqrt } from "../geometry/math.ts"
import { lengthOf, normalOf } from "../geometry/space.ts"
import { cellAt, createCells } from "./cells.ts"

const REACH = 0.05, CELLS_PER_UNIT = 20

// How open both faces of every particle are, 255 without any paper around it: [front, back, ...].
export function createOcclusion(places: Float32Array, corners: Int32Array, spacing: number) {
  const count = places.length / 3, { heads, next } = createCells(count), own = new Float64Array(9)
  return () => {
    const normals = new Float32Array(places.length), blocked = new Float32Array(2 * count)
    for (let index = 0; index < corners.length; index += 3) {
      const triangle = corners.subarray(index, index + 3), [a = 0, b = 0, c = 0] = triangle
      normalOf(places, a, b, c, own)
      for (const at of triangle) for (let axis = 0; axis < 3; axis++) normals[at + axis] = (normals[at + axis] ?? 0) + (own[axis] ?? 0)
    }
    for (let at = 0; at < places.length; at += 3) {
      const x = normals[at] ?? 0, y = normals[at + 1] ?? 0, z = normals[at + 2] ?? 0, share = 1 / (lengthOf(x, y, z) + 1e-12)
      normals[at] = x * share
      normals[at + 1] = y * share
      normals[at + 2] = z * share
    }
    // How far the direction (dx, dy, dz) stands out of the surface decides which face it covers.
    const cover = (particle: number, dx: number, dy: number, dz: number, share: number, strength: number) => {
      const at = 3 * particle, out = (dx * (normals[at] ?? 0) + dy * (normals[at + 1] ?? 0) + dz * (normals[at + 2] ?? 0)) * share
      const face = 2 * particle + (out < 0 ? 1 : 0)
      if (abs(out) > 0.15) blocked[face] = (blocked[face] ?? 0) + (abs(out) - 0.15) * strength
    }
    heads.fill(-1)
    for (let particle = 0; particle < count; particle++) {
      const x = places[3 * particle] ?? 0, y = places[3 * particle + 1] ?? 0, z = places[3 * particle + 2] ?? 0
      const cellX = floor(x * CELLS_PER_UNIT), cellY = floor(y * CELLS_PER_UNIT), cellZ = floor(z * CELLS_PER_UNIT)
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) {
        for (let other = heads[cellAt(cellX + a, cellY + b, cellZ + c)] ?? -1; other >= 0; other = next[other] ?? -1) {
          const dx = (places[3 * other] ?? 0) - x, dy = (places[3 * other + 1] ?? 0) - y, dz = (places[3 * other + 2] ?? 0) - z
          const squared = dx * dx + dy * dy + dz * dz
          if (squared > REACH * REACH || squared < 1e-10) continue
          const share = 1 / sqrt(squared), strength = 1 - squared / (REACH * REACH)
          cover(particle, dx, dy, dz, share, strength)
          cover(other, -dx, -dy, -dz, share, strength)
        }
      }
      const cell = cellAt(cellX, cellY, cellZ)
      next[particle] = heads[cell] ?? -1
      heads[cell] = particle
    }
    return Uint8Array.from(blocked, sum => 255 * exp(-sum * (spacing * spacing * 260)))
  }
}
