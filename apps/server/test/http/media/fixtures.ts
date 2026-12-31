import { readFile } from "node:fs/promises"
import { Effect } from "effect"
import sharp from "sharp"
import { saveMedia } from "@easter-review-desk/storage/media"
import { withStore } from "../../storage/fixtures.ts"

export const makeFixtures = (folder: string) => withStore(folder, Effect.gen(function* () {
  const png = yield* Effect.promise(() => sharp({ create: { width: 400, height: 300, channels: 3, background: "#4273a8" } }).png().toBuffer())
  const crop = yield* Effect.promise(() => sharp(png).extract({ left: 20, top: 20, width: 100, height: 80 }).png().toBuffer())
  const video = Uint8Array.from(yield* Effect.promise(() => readFile(new URL("../../../../../packages/test-kit/fixtures/prototype/media/recording.mp4", import.meta.url))))
  const save = (bytes: Uint8Array) => saveMedia(folder, bytes, (key) => Effect.succeed(key))
  return {
    png: { bytes: png, key: yield* save(png) },
    crop: { bytes: crop, key: yield* save(crop) },
    video: { bytes: video, key: yield* save(video) },
  }
}))
