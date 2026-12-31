import { cos, hypot, sin } from "../geometry/math.ts"
import { dot, unit, type Vector } from "../geometry/space.ts"

export type Quaternion = readonly [x: number, y: number, z: number, w: number]

// Turns further: `spin` radians per second around x, y and z for some seconds.
export function turnBy(spin: Vector, seconds: number, [bx, by, bz, bw]: Quaternion): Quaternion {
  const half = hypot(...spin) * seconds / 2, [x, y, z] = unit(spin), ax = x * sin(half), ay = y * sin(half), az = z * sin(half), aw = cos(half)
  return [
    aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz,
  ]
}

// Rotates about the center of the ball, squashes along a world axis, scales, then moves to the target. Column major 4x4.
export function bodyMatrix(center: Vector, [x, y, z, w]: Quaternion, axis: Vector, squash: number, size: number, target: Vector) {
  const wide = 1 + squash * 0.45, along = 1 - squash, matrix = new Float32Array(16)
  const columns: Vector[] = [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ]
  columns.forEach((column, index) => {
    const share = dot(column, axis)
    matrix.set(column.map((value, row) => size * (value * wide + (axis[row] ?? 0) * share * (along - wide))), 4 * index)
  })
  matrix.set(target.map((value, row) =>
    value - ((matrix[row] ?? 0) * center[0] + (matrix[4 + row] ?? 0) * center[1] + (matrix[8 + row] ?? 0) * center[2])), 12)
  matrix[15] = 1
  return [...matrix]
}
