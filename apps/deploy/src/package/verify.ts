import { Effect, Schema } from "effect"
import { readArchive } from "./archive.ts"

export class ImagePlatformMismatch extends Schema.TaggedError<ImagePlatformMismatch>()("ImagePlatformMismatch", {
  image: Schema.String,
  found: Schema.String,
  expected: Schema.String,
}) {
  override get message() {
    return `a(z) ${this.image} image platformja ${this.found}, a PLATFORM pedig ${this.expected}: a NAS-on nem futna, ezért nem töltöm fel`
  }
}

export class ImageMissing extends Schema.TaggedError<ImageMissing>()("ImageMissing", { image: Schema.String }) {
  override get message() {
    return `a(z) ${this.image} image nincs az image-csomagban; ellenőrizd a docker save kimenetét, majd futtasd újra a telepítőt`
  }
}

// Checks before any upload that the archive holds every image with the configured platform.
export const verifyArchive = Effect.fnUntraced(function* (path: string, images: readonly string[], platform: string) {
  const archived = yield* readArchive(path)
  for (const image of images) {
    const found = archived.find(({ tags }) => tags.includes(image))
    if (found === undefined) return yield* new ImageMissing({ image })
    if (found.platform !== platform) return yield* new ImagePlatformMismatch({ image, found: found.platform, expected: platform })
  }
})
