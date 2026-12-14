export interface ImageVariantsGolden {
  readonly recordedWith: string
  readonly viewport: {
    readonly width: number
    readonly height: number
    readonly deviceScaleFactor: number
  }
  readonly reviewId: string
  readonly grid: {
    readonly images: number
    readonly titles: readonly string[]
    readonly recommended: number
  }
  readonly compare: {
    readonly option: string
    readonly images: number
    readonly labels: readonly string[]
  }
  readonly mark: {
    readonly option: string
    readonly src: string
    readonly images: number
    readonly note: string
  }
}

export const goldenFile = new URL(
  "../../goldens/image-variants/prototype.json",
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

function isViewport(value: unknown): boolean {
  return (
    isNumber(at(value, "width")) &&
    isNumber(at(value, "height")) &&
    isNumber(at(value, "deviceScaleFactor"))
  )
}

function isScene(value: unknown, keys: readonly string[]): boolean {
  return keys.every((key) => at(value, key) !== undefined)
}

export function isImageVariantsGolden(
  value: unknown
): value is ImageVariantsGolden {
  const grid = at(value, "grid")
  const compare = at(value, "compare")
  const mark = at(value, "mark")
  return (
    isString(at(value, "recordedWith")) &&
    isViewport(at(value, "viewport")) &&
    isString(at(value, "reviewId")) &&
    isScene(grid, ["images", "titles", "recommended"]) &&
    isNumber(at(grid, "images")) &&
    isStringArray(at(grid, "titles")) &&
    isNumber(at(grid, "recommended")) &&
    isScene(compare, ["option", "images", "labels"]) &&
    isString(at(compare, "option")) &&
    isNumber(at(compare, "images")) &&
    isStringArray(at(compare, "labels")) &&
    isScene(mark, ["option", "src", "images", "note"]) &&
    isString(at(mark, "option")) &&
    isString(at(mark, "src")) &&
    isNumber(at(mark, "images")) &&
    isString(at(mark, "note"))
  )
}
