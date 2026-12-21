export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

export function isNonArrayRecord(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && !Array.isArray(value)
}

export function isString(value: unknown): value is string {
  return typeof value === "string"
}

export function isNumber(value: unknown): value is number {
  return typeof value === "number"
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString)
}

export function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(isNumber)
}

export interface ServeLine {
  readonly url: string
}

export function isServeLine(value: unknown): value is ServeLine {
  return isRecord(value) && Object.entries(value).some(([key, field]) => key === "url" && isString(field))
}

export function isUrlLine(value: unknown): value is ServeLine {
  return isRecord(value) && isString(value["url"])
}

export interface ElementRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export function isElementRect(value: unknown): value is ElementRect {
  return typeof value === "object" && value !== null &&
    "left" in value && typeof value.left === "number" &&
    "top" in value && typeof value.top === "number" &&
    "width" in value && typeof value.width === "number" &&
    "height" in value && typeof value.height === "number"
}
