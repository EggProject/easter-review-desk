export type GoldenSide = "before" | "after"

export interface TextDiffGolden {
  readonly recordedWith: string
  readonly viewport: {
    readonly width: number
    readonly height: number
    readonly deviceScaleFactor: number
  }
  readonly reviewId: string
  readonly columns: number
  readonly titles: readonly string[]
  readonly removed: GoldenStyle
  readonly added: GoldenStyle
  readonly selection: {
    readonly side: GoldenSide
    readonly start: number
    readonly end: number
    readonly quote: string
  }
  readonly markButton: string
  readonly hint: string
}

export interface GoldenStyle {
  readonly token: string
  readonly alpha: number
  readonly decoration: string
}

export const goldenFile = new URL(
  "../../goldens/text-diff/prototype.json",
  import.meta.url
)

function at(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined
  return Object.entries(value).find(([name]) => name === key)?.[1]
}

function isString(value: unknown): value is string {
  return typeof value === "string"
}

function isNumber(value: unknown): value is number {
  return typeof value === "number"
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString)
}

function isStyle(value: unknown): value is GoldenStyle {
  return (
    isString(at(value, "token")) &&
    isNumber(at(value, "alpha")) &&
    isString(at(value, "decoration"))
  )
}

function isSide(value: unknown): value is GoldenSide {
  return value === "before" || value === "after"
}

export function isTextDiffGolden(value: unknown): value is TextDiffGolden {
  const viewport = at(value, "viewport")
  const selection = at(value, "selection")
  return (
    isString(at(value, "recordedWith")) &&
    isNumber(at(viewport, "width")) &&
    isNumber(at(viewport, "height")) &&
    isNumber(at(viewport, "deviceScaleFactor")) &&
    isString(at(value, "reviewId")) &&
    isNumber(at(value, "columns")) &&
    isStringArray(at(value, "titles")) &&
    isStyle(at(value, "removed")) &&
    isStyle(at(value, "added")) &&
    isSide(at(selection, "side")) &&
    isNumber(at(selection, "start")) &&
    isNumber(at(selection, "end")) &&
    isString(at(selection, "quote")) &&
    isString(at(value, "markButton")) &&
    isString(at(value, "hint"))
  )
}
