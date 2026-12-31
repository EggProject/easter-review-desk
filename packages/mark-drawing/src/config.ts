import input from "../config.json"

export function fields(value: unknown, ...keys: string[]): Record<string, unknown> {
  if (!record(value) || Object.keys(value).length !== keys.length ||
    !Object.keys(value).every((key) => keys.includes(key))) {
    throw new TypeError(`Expected mark-engine fields: ${keys.join(", ")}`)
  }
  return value
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function integer(value: unknown, minimum: number, maximum = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum
}

export function decodeGeometry(value: unknown) {
  const { dragPx, widthTolerancePx, edgeTolerancePx } =
    fields(value, "dragPx", "widthTolerancePx", "edgeTolerancePx")
  if (!integer(dragPx, 0) || !integer(widthTolerancePx, 0) || !integer(edgeTolerancePx, 0))
    throw new RangeError("Invalid mark-engine geometry")
  return Object.freeze({ dragPx, widthTolerancePx, edgeTolerancePx })
}

export const geometry = decodeGeometry(input.geometry)
