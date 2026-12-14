import { Effect, Schema } from "effect"

export interface PixelArea {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface PictureSize {
  readonly width: number
  readonly height: number
}

export class CropAreaError extends Schema.TaggedError<CropAreaError>()("CropAreaError", {
  reason: Schema.Literals(["Empty", "Fractional", "Outside"]),
  message: Schema.String,
}) {}

export const validateArea = Effect.fnUntraced(function* (area: PixelArea, size: PictureSize) {
  if (area.width <= 0 || area.height <= 0) {
    return yield* new CropAreaError({
      reason: "Empty",
      message: `The crop area must have a positive width and height, got ${String(area.width)} by ${String(area.height)}`,
    })
  }
  if (![area.left, area.top, area.width, area.height].every(Number.isSafeInteger)) {
    return yield* new CropAreaError({
      reason: "Fractional",
      message: "The crop area must be whole pixels",
    })
  }
  if (area.left < 0 || area.top < 0 || area.left + area.width > size.width || area.top + area.height > size.height) {
    return yield* new CropAreaError({
      reason: "Outside",
      message: `The crop area ${String(area.left)},${String(area.top)} ${String(area.width)} by ${String(area.height)} does not lie inside the ${String(size.width)} by ${String(size.height)} picture`,
    })
  }
})
