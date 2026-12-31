import { geometry } from "./config.ts"

export function sameWidth(a: number, b: number): boolean {
  return Math.abs(a - b) <= geometry.widthTolerancePx
}

export function offeredWidth(
  width: number,
  widths: readonly number[]
): number | undefined {
  return widths.find((item) => sameWidth(width, item))
}
