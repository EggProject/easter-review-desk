import { isElementRect, isNumberArray, type ElementRect } from "@easter-review-desk/browser-harness/guards"

export interface InteriorGolden {
  readonly area: ElementRect
  readonly width: number
  readonly height: number
  readonly rgba: readonly number[]
}

export function isInteriorGolden(value: unknown): value is InteriorGolden {
  return (
    typeof value === "object" &&
    value !== null &&
    "area" in value &&
    isElementRect(value.area) &&
    "width" in value &&
    typeof value.width === "number" &&
    "height" in value &&
    typeof value.height === "number" &&
    "rgba" in value &&
    isNumberArray(value.rgba)
  )
}

interface CropMeasurements {
  readonly sourceWidth: number
  readonly sourceHeight: number
  readonly interiorWidth: number
  readonly interiorHeight: number
  readonly interiorRgba: readonly number[]
  readonly cornerWidth: number
  readonly cornerHeight: number
  readonly cornerRgba: readonly number[]
  readonly sourcePixel: readonly number[]
}

export function isCropMeasurements(value: unknown): value is CropMeasurements {
  return (
    typeof value === "object" &&
    value !== null &&
    "sourceWidth" in value &&
    typeof value.sourceWidth === "number" &&
    "sourceHeight" in value &&
    typeof value.sourceHeight === "number" &&
    "interiorWidth" in value &&
    typeof value.interiorWidth === "number" &&
    "interiorHeight" in value &&
    typeof value.interiorHeight === "number" &&
    "interiorRgba" in value &&
    isNumberArray(value.interiorRgba) &&
    "cornerWidth" in value &&
    typeof value.cornerWidth === "number" &&
    "cornerHeight" in value &&
    typeof value.cornerHeight === "number" &&
    "cornerRgba" in value &&
    isNumberArray(value.cornerRgba) &&
    "sourcePixel" in value &&
    isNumberArray(value.sourcePixel)
  )
}
