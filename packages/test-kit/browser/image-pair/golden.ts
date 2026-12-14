export interface ImagePairReviewGolden {
  readonly kind: string
  readonly labels: readonly string[]
  readonly widths: readonly number[]
  readonly defaultWidth: number
  readonly sources: readonly string[]
}

export interface ImagePairSceneGolden {
  readonly reviewId: string
  readonly width: number
  readonly view?: string
  readonly size?: string
  readonly labels?: readonly string[]
  readonly sources: readonly string[]
}

export interface ImagePairGolden {
  readonly recordedWith: string
  readonly viewport: {
    readonly width: number
    readonly height: number
    readonly deviceScaleFactor: number
  }
  readonly reviews: Readonly<Record<string, ImagePairReviewGolden>>
  readonly tooltips: {
    readonly visibility: string
    readonly drawing: string
    readonly widths: Readonly<Record<string, string>>
    readonly views: Readonly<Record<string, string>>
    readonly sizes: Readonly<Record<string, string>>
  }
  readonly fit: {
    readonly windowWidth: number
    readonly imageWidth: number
    readonly gap: number
  }
  readonly warning: {
    readonly reviewId: string
    readonly width: number
    readonly title: string
    readonly label: string
    readonly message: string
  }
  readonly narrow: {
    readonly width: number
    readonly height: number
    readonly reviewId: string
  }
  readonly scenes: {
    readonly default: ImagePairSceneGolden
    readonly slider: ImagePairSceneGolden
    readonly difference: ImagePairSceneGolden
    readonly warning: ImagePairSceneGolden
    readonly narrow: ImagePairSceneGolden
    readonly markColor: {
      readonly reviewId: string
      readonly width: number
      readonly sideId: string
      readonly from: { readonly x: number; readonly y: number }
      readonly to: { readonly x: number; readonly y: number }
      readonly color: string
      readonly note: string
    }
  }
  readonly differenceTest: {
    readonly width: number
    readonly changed: { readonly x: number; readonly y: number }
    readonly changedMin: number
    readonly control: { readonly x: number; readonly y: number }
    readonly controlMax: number
  }
}

export const goldenFile = new URL(
  "../../goldens/image-pair/prototype.json",
  import.meta.url
)

function at(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined
  return Object.entries(value).find(([name]) => name === key)?.[1]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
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

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(isNumber)
}

function isStringMap(value: unknown): boolean {
  return isRecord(value) && Object.values(value).every(isString)
}

function isPoint(value: unknown): boolean {
  return isNumber(at(value, "x")) && isNumber(at(value, "y"))
}

function isReview(value: unknown): value is ImagePairReviewGolden {
  return (
    isString(at(value, "kind")) &&
    isStringArray(at(value, "labels")) &&
    isNumberArray(at(value, "widths")) &&
    isNumber(at(value, "defaultWidth")) &&
    isStringArray(at(value, "sources"))
  )
}

function isScene(value: unknown): value is ImagePairSceneGolden {
  const view = at(value, "view")
  const size = at(value, "size")
  const labels = at(value, "labels")
  return (
    isString(at(value, "reviewId")) &&
    isNumber(at(value, "width")) &&
    (view === undefined || isString(view)) &&
    (size === undefined || isString(size)) &&
    (labels === undefined || isStringArray(labels)) &&
    isStringArray(at(value, "sources"))
  )
}

export function isImagePairGolden(value: unknown): value is ImagePairGolden {
  const viewport = at(value, "viewport")
  const reviews = at(value, "reviews")
  const tooltips = at(value, "tooltips")
  const fit = at(value, "fit")
  const warning = at(value, "warning")
  const narrow = at(value, "narrow")
  const scenes = at(value, "scenes")
  const markColor = at(scenes, "markColor")
  const differenceTest = at(value, "differenceTest")
  return (
    isString(at(value, "recordedWith")) &&
    isNumber(at(viewport, "width")) &&
    isNumber(at(viewport, "height")) &&
    isNumber(at(viewport, "deviceScaleFactor")) &&
    isRecord(reviews) &&
    Object.values(reviews).every(isReview) &&
    isString(at(tooltips, "visibility")) &&
    isString(at(tooltips, "drawing")) &&
    isStringMap(at(tooltips, "widths")) &&
    isStringMap(at(tooltips, "views")) &&
    isStringMap(at(tooltips, "sizes")) &&
    isNumber(at(fit, "windowWidth")) &&
    isNumber(at(fit, "imageWidth")) &&
    isNumber(at(fit, "gap")) &&
    isString(at(warning, "reviewId")) &&
    isNumber(at(warning, "width")) &&
    isString(at(warning, "title")) &&
    isString(at(warning, "label")) &&
    isString(at(warning, "message")) &&
    isNumber(at(narrow, "width")) &&
    isNumber(at(narrow, "height")) &&
    isString(at(narrow, "reviewId")) &&
    isScene(at(scenes, "default")) &&
    isScene(at(scenes, "slider")) &&
    isScene(at(scenes, "difference")) &&
    isScene(at(scenes, "warning")) &&
    isScene(at(scenes, "narrow")) &&
    isString(at(markColor, "reviewId")) &&
    isNumber(at(markColor, "width")) &&
    isString(at(markColor, "sideId")) &&
    isPoint(at(markColor, "from")) &&
    isPoint(at(markColor, "to")) &&
    isString(at(markColor, "color")) &&
    isString(at(markColor, "note")) &&
    isNumber(at(differenceTest, "width")) &&
    isPoint(at(differenceTest, "changed")) &&
    isNumber(at(differenceTest, "changedMin")) &&
    isPoint(at(differenceTest, "control")) &&
    isNumber(at(differenceTest, "controlMax"))
  )
}
