import { StorageSettings } from "@easter-review-desk/storage/settings"
import { join } from "node:path"
import type { MarkPicture } from "@easter-review-desk/domain-schemas/mark"
import { Effect, FileSystem } from "effect"
import type { PixelArea } from "../../media/images/area.ts"
import { ImageService } from "../../media/images/service.ts"
import { saveMedia } from "@easter-review-desk/storage/media"
import { MarkRefusal } from "./errors.ts"

const pngPrefix = "data:image/png;base64,"
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const pictureSource = (name: string) => `/api/media/${name}`

export const selectionBytes = Effect.fnUntraced(function* ({ src, width, height }: MarkPicture) {
  const encoded = src.slice(pngPrefix.length)
  const bytes = Buffer.from(encoded, "base64")
  const invalid = () => new MarkRefusal({ reason: "kind" })
  if (!src.startsWith(pngPrefix) || !bytes.subarray(0, pngSignature.length).equals(pngSignature) ||
    bytes.toString("base64") !== encoded) return yield* invalid()
  const images = yield* ImageService
  const size = yield* images.measure(bytes).pipe(Effect.mapError(invalid))
  if (size.width !== width || size.height !== height) return yield* invalid()
  return bytes
})

export const saveSelection = <A, E, R>(
  folder: string, picture: MarkPicture, bytes: Uint8Array,
  write: (picture: MarkPicture, name: string) => Effect.Effect<A, E, R>,
) => saveMedia(folder, bytes, (name) => write({ ...picture, src: pictureSource(name) }, name)).pipe(Effect.orDie)

export const saveCrop = Effect.fnUntraced(function* (folder: string, source: string, area: PixelArea) {
  const { storage } = yield* StorageSettings
  const fs = yield* FileSystem.FileSystem
  const images = yield* ImageService
  const bytes = yield* fs.readFile(join(folder, storage.media, source)).pipe(Effect.orDie)
  const { name, width, height } = yield* images.crop(folder, bytes, area).pipe(Effect.orDie)
  return { name, picture: { src: pictureSource(name), width, height, x: 0, y: 0, w: 1, h: 1 } }
})
