import { storage } from "../../src/settings.ts"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Deferred, Effect, Fiber, FileSystem } from "effect"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { send } from "../reviews/batch/requests.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { form, textItem, upload, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { image, imageBytes, imageSide } from "../reviews/marks/samples.ts"
import { openFrames } from "./frames.ts"
import { makeHeldStep } from "./held-step.ts"
import { makeEventHttp, openEventHttp } from "./http.ts"
import { submittedPage } from "./submitted-pictures.ts"

const heldImages = Effect.gen(function* () {
  const images = yield* ImageService
  const step = yield* makeHeldStep
  return { step, service: ImageService.of({ ...images, measure: (bytes) => step.hold(images.measure(bytes)) }) }
})

const pictureUpload = Effect.gen(function* () {
  const picture = new Blob([Uint8Array.from(yield* imageBytes)], { type: "image/png" })
  const { title, question, sessionId, issueKey, page, tags } = textItem
  const body = form({ title, question, sessionId, issueKey, page, tags, kind: "single", sides: [imageSide] }, [image.path, picture])
  return { method: "POST", headers: uploadHeaders, body }
})

const submission = Effect.map(submittedPage, (page) => ({
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(page),
}))

for (const { name, path, init, kind } of [
  { name: "an upload", path: "/api/reviews/", init: pictureUpload, kind: "review" },
  { name: "a submission", path: "/api/submissions/", init: submission, kind: "submission" },
]) {
  it.effect(`opens the Desk and saves a comment while the pictures of ${name} are still being measured`, () =>
    inBatchStore(() => Effect.gen(function* () {
      const { step, service } = yield* heldImages
      const { request } = yield* openEventHttp.pipe(Effect.provideService(ImageService, service))
      const existing = yield* upload(request, form({ ...textItem, title: "Other work" }), "text before the measuring")
      const sending = yield* Effect.forkChild(request(path, yield* init))
      yield* step.started

      const next = yield* openFrames(request)
      expect(yield* next, "snapshot during the measuring").toMatchObject({ kind: "snapshot", state: { submissions: [] } })
      const commented = yield* send(request, "POST", `${existing.reviewId}/comments`, { author: "user", text: "Check it." })
      expect(commented.status, "comment during the measuring").toBe(200)
      expect(yield* next, "live event during the measuring").toMatchObject({ kind: "comment", reviewId: existing.reviewId })

      const independent = yield* upload(request, form({ ...textItem, title: "Independent upload" }), "during measurement")
      expect(yield* next).toMatchObject({ kind: "review", review: { id: independent.reviewId } })
      yield* step.release
      const response = yield* Fiber.join(sending)
      expect(response.status, "the measured write").toBe(200)
      expect(yield* next, "live event of the measured write").toMatchObject({ kind })
    })))
}

it.effect("leaves no staged file and prepares the next upload after a disconnect during the measuring", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const { step, service } = yield* heldImages
    const disconnected = yield* Deferred.make<undefined>()
    const answered = yield* Deferred.make<undefined>()
    let first = true
    const { request } = yield* makeEventHttp((incoming, _arrival, forward) => {
      if (!first) return
      first = false
      incoming.signal.addEventListener("abort", () => { Deferred.doneUnsafe(disconnected, Effect.succeed(undefined)) })
      return Effect.uninterruptible(Effect.promise(() => forward(incoming)).pipe(
        Effect.ensuring(Deferred.succeed(answered, undefined)),
      ))
    }).pipe(Effect.provideService(ImageService, service))
    const sending = yield* Effect.forkChild(request("/api/reviews/", yield* pictureUpload))
    yield* step.started

    yield* Fiber.interrupt(sending)
    yield* Deferred.await(disconnected)
    yield* step.release
    yield* Deferred.await(answered)
    expect(yield* fs.readDirectory(join(folder, storage.media)), "nothing staged, nothing published").toStrictEqual([])
    const next = yield* request("/api/reviews/", yield* pictureUpload)
    expect(next.status, "the upload after the disconnect").toBe(200)
  })))
