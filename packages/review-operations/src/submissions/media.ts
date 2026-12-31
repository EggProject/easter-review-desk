import { StorageSettings } from "@easter-review-desk/storage/settings"
import { join } from "node:path"
import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import { Effect, FileSystem } from "effect"
import { selectionBytes } from "../reviews/marks/capture.ts"
import { SubmissionRefusal } from "./refusal.ts"

export const stagePictures = Effect.fnUntraced(function* (
  folder: string, id: string, marks: Submission["marks"],
) {
  const { storage } = yield* StorageSettings
  const fs = yield* FileSystem.FileSystem
  if (marks.length === 0) {
    return yield* new SubmissionRefusal({ reason: "missing-or-invalid-screenshot", message: "A screenshot is required." })
  }
  const staged = yield* fs.makeTempDirectoryScoped({
    directory: join(folder, storage.media), prefix: storage.submissionPrefix + storage.pictures + "-",
  })
  const stored = yield* Effect.forEach(marks, ({ picture, ...mark }, index) => Effect.gen(function* () {
    const number = String(index + 1)
    // A disconnect waits for the running decoder and write, so nothing is written into the folder after its removal.
    const bytes = yield* selectionBytes(picture).pipe(Effect.mapError(() =>
      new SubmissionRefusal({ reason: "missing-or-invalid-screenshot", message: "Hiányzó jelöléskép" })), Effect.uninterruptible)
    const name = `${number}${storage.pictureExtension}`
    yield* fs.writeFile(join(staged, name), bytes).pipe(Effect.uninterruptible)
    return { ...mark, picture: { ...picture, src: `/api/media/${encodeURIComponent(`${id}/${name}`)}` } }
  }))
  return { staged, destination: join(folder, storage.media, id), marks: stored }
})
