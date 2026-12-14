export function sameWidth(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1
}

export function offeredWidth(
  width: number,
  widths: number[]
): number | undefined {
  return widths.find((item) => sameWidth(width, item))
}
