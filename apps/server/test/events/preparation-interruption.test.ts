import { storage } from "../../src/config.ts"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem, Schema } from "effect"
import { Multipart } from "effect/http"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { prepareSave, prepareSubmission } from "@easter-review-desk/review-operations/review-operations"
import { member, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, textItem } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { inBatchStore } from "../reviews/batch/store.ts"
import { image, imageBytes, imageSide } from "../reviews/marks/samples.ts"
import { makeHeldStep } from "./held-step.ts"
import { submittedPage } from "./submitted-pictures.ts"

const fromFile = Schema.decodeUnknownSync(Schema.toCodecJson(Multipart.PersistedFileSchema))
type Held = Effect.Success<typeof makeHeldStep>

const uploadedFile = Effect.fnUntraced(function* (folder: string, name: string, bytes: Uint8Array) {
  const fs = yield* FileSystem.FileSystem
  const path = join(folder, name)
  yield* fs.writeFile(path, bytes)
  return fromFile({ key: "file", name, contentType: "application/octet-stream", path })
})

const pictureItem = { ...base, kind: "single", sides: [imageSide] } as const

const pictureUpload = Effect.fnUntraced(function* (folder: string) {
  return prepareSave(pictureItem, [yield* uploadedFile(folder, image.path, yield* imageBytes)])
})

const holdMeasure = <A, E, R>(step: Held, preparation: Effect.Effect<A, E, R>) => Effect.gen(function* () {
  const images = yield* ImageService
  yield* preparation.pipe(Effect.provideService(ImageService,
    ImageService.of({ ...images, measure: (bytes) => step.hold(images.measure(bytes)) })), Effect.orDie)
})

const holdFileSystem = <A, E, R>(
  replace: (fs: FileSystem.FileSystem) => Partial<FileSystem.FileSystem>, preparation: Effect.Effect<A, E, R>,
) => Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  yield* preparation.pipe(Effect.provideService(FileSystem.FileSystem, { ...fs, ...replace(fs) }), Effect.orDie)
})

const cases = [
  {
    name: "a picture of an upload is measured",
    prepare: (folder: string, step: Held) => Effect.flatMap(pictureUpload(folder), (upload) => holdMeasure(step, upload)),
  },
  {
    name: "the file of an upload is copied",
    prepare: (folder: string, step: Held) => Effect.flatMap(pictureUpload(folder), (upload) =>
      holdFileSystem((fs) => ({ copyFile: (from, to) => step.hold(fs.copyFile(from, to)) }), upload)),
  },
  {
    name: "a member of an archive is written",
    prepare: (folder: string, step: Held) => Effect.gen(function* () {
      const archive = yield* zipFile(folder, [member(image.path, Buffer.from(yield* imageBytes))])
      const upload = prepareSave(textItem, [yield* uploadedFile(folder, "card.zip", yield* Effect.promise(() => archive.bytes()))])
      return yield* holdFileSystem((fs) => ({
        writeFile: (path, data, options) => step.hold(fs.writeFile(path, data, options)),
      }), upload)
    }),
  },
  {
    name: "a picture of a submission is measured",
    prepare: (folder: string, step: Held) => Effect.flatMap(submittedPage, (page) =>
      holdMeasure(step, prepareSubmission(folder, page, "desk"))),
  },
  {
    name: "a picture of a submission is written",
    prepare: (folder: string, step: Held) => Effect.flatMap(submittedPage, (page) =>
      holdFileSystem((fs) => ({
        writeFile: (path, data, options) => step.hold(fs.writeFile(path, data, options)),
      }), prepareSubmission(folder, page, "desk"))),
  },
]

for (const { name, prepare } of cases) {
  it.effect(`lets the running step end before the next preparation when interrupted while ${name}`, () =>
    inBatchStore((folder) => Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const events = yield* LiveEvents
      const step = yield* makeHeldStep
      const media = join(folder, storage.media)
      // The scope is outside the preparation, as in the handlers: the permit is free before the staged files go.
      const first = yield* Effect.forkChild(events.prepare(prepare(folder, step)).pipe(Effect.scoped))
      yield* step.started
      const next = yield* Effect.forkChild(
        events.prepare(Effect.sync(() => { step.log.push("next preparation") })), { startImmediately: true },
      )
      const interrupting = yield* Effect.forkChild(Fiber.interrupt(first), { startImmediately: true })
      yield* step.release
      yield* Fiber.join(interrupting)
      yield* Fiber.join(next)

      expect(step.log).toStrictEqual(["held step ended", "next preparation"])
      expect(yield* fs.readDirectory(media), "no staged file").toStrictEqual([])
    }).pipe(Effect.provide(LiveEvents.layer))))
}
