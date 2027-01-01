import { storage } from "../../../src/settings.ts"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { saveMark } from "@easter-review-desk/review-operations/review-operations"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { form, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { Effect, Fiber, FileSystem } from "effect"
import { makeHeldStep } from "../../events/held-step.ts"
import { webMarks } from "./http.ts"
import { htmlSample } from "./samples.ts"
import { readFixtureState } from "./state.ts"
import { inMarkStore } from "./store.ts"

for (const stage of ["write", "rename"]) {
  it.effect(`finishes a pending capture ${stage} before rolling back an interrupted HTML mark`, () =>
    inMarkStore((folder) => Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const media = join(folder, storage.media)
      const request = yield* webMarks(folder)
      const { meta, mark, file } = yield* htmlSample(folder)
      const { reviewId } = yield* upload(request, form(meta, ["cart.zip", file]), "HTML")
      const before = yield* readFixtureState(reviewId)
      const originalFiles = yield* fs.readDirectory(media)
      const step = yield* makeHeldStep
      const finalizer = yield* MediaFinalizer
      const writing = yield* Effect.forkChild(saveMark(reviewId, mark).pipe(
        Effect.provideService(FileSystem.FileSystem, {
          ...fs, writeFile: (path, data, options) => {
            const write = fs.writeFile(path, data, options)
            return stage === "write" ? step.hold(write) : write
          },
        }),
        Effect.provideService(MediaFinalizer, MediaFinalizer.of({
          finalize: (from, to) => {
            const move = finalizer.finalize(from, to)
            return stage === "rename" ? step.hold(move) : move
          },
        })),
      ))
      yield* step.started
      const interrupted = yield* Effect.forkChild(Fiber.interrupt(writing), { startImmediately: true })
      yield* step.release
      yield* Fiber.join(interrupted)
      expect(step.log).toEqual(["held step ended"])
      expect(yield* readFixtureState(reviewId)).toStrictEqual(before)
      expect(yield* fs.readDirectory(media)).toEqual(originalFiles)
      const saved = yield* saveMark(reviewId, mark)
      expect(saved.n).toBe(2)
    })))
}
