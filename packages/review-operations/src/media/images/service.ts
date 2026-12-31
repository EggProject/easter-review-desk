import { Context, Effect, FileSystem, Layer, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { MediaFinalizer, saveMedia } from "@easter-review-desk/storage/media"
import type { StorageSettings } from "@easter-review-desk/storage/settings"
import type { PixelArea, PictureSize } from "./area.ts"
import { CropAreaError, validateArea } from "./area.ts"

export interface Crop {
  readonly name: string
  readonly width: number
  readonly height: number
}

export class ImageDecodeError extends Schema.TaggedError<ImageDecodeError>()("ImageDecodeError", {
  message: Schema.String,
}) {}

export class CropStoreError extends Schema.TaggedError<CropStoreError>()("CropStoreError", {
  message: Schema.String,
}) {}

const describe = (cause: unknown) => cause instanceof Error ? cause.message : String(cause)

const decodeError = (cause: unknown) => new ImageDecodeError({ message: describe(cause) })

const measure = Effect.fn("images.measure")(function* (bytes: Uint8Array) {
  const { info } = yield* Effect.tryPromise({
    try: async () => {
      const { default: sharp } = await import("sharp")
      return sharp(bytes).autoOrient().raw().toBuffer({ resolveWithObject: true })
    },
    catch: decodeError,
  })
  return { width: info.width, height: info.height }
})

const encodeCrop = (bytes: Uint8Array, area: PixelArea) =>
  Effect.tryPromise({
    try: async () => {
      const { default: sharp } = await import("sharp")
      return sharp(bytes).autoOrient().extract(area).png().toBuffer()
    },
    catch: decodeError,
  })

const crop = Effect.fn("images.crop")(function* (dataFolder: string, bytes: Uint8Array, area: PixelArea) {
  const size = yield* measure(bytes)
  yield* validateArea(area, size)
  const png = yield* encodeCrop(bytes, area)
  return yield* saveMedia(dataFolder, png, (name) => Effect.succeed({ name, width: area.width, height: area.height })).pipe(
    Effect.mapError((cause) => new CropStoreError({ message: describe(cause) })),
  )
})

export class ImageService extends Context.Service<ImageService, {
  readonly measure: (bytes: Uint8Array) => Effect.Effect<PictureSize, ImageDecodeError>
  readonly crop: (dataFolder: string, bytes: Uint8Array, area: PixelArea) => Effect.Effect<Crop, ImageDecodeError | CropAreaError | CropStoreError, FileSystem.FileSystem | SqlClient.SqlClient | MediaFinalizer | StorageSettings>
}>()("server/media/images/ImageService") {
  static readonly layer = Layer.succeed(ImageService, ImageService.of({ measure, crop }))
}
