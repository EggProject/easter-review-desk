import { join } from "node:path"
import type { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { Effect, FileSystem } from "effect"
import { selectionBytes } from "../reviews/marks/capture.ts"
import { SubmissionRefusal } from "./refusal.ts"

export const stagePictures = Effect.fnUntraced(function* (
  folder: string, id: string, marks: Submission["marks"],
) {
  const fs = yield* FileSystem.FileSystem
  if (marks.length === 0) {
    return yield* new SubmissionRefusal({ reason: "missing-or-invalid-screenshot", message: "A screenshot is required." })
  }
  const temporary = yield* fs.makeTempDirectoryScoped({ directory: folder, prefix: ".submission-" })
  const staged = join(temporary, "pictures")
  yield* fs.makeDirectory(staged)
  const stored = yield* Effect.forEach(marks, ({ picture, note }, index) => Effect.gen(function* () {
    const number = String(index + 1)
    const bytes = yield* selectionBytes(picture).pipe(Effect.mapError(() =>
      new SubmissionRefusal({ reason: "missing-or-invalid-screenshot", message: `Missing or invalid screenshot for mark ${number}.` })))
    const name = `${number}.png`
    yield* fs.writeFile(join(staged, name), bytes)
    return { note, picture: { ...picture, src: `/api/media/${encodeURIComponent(`${id}/${name}`)}` } }
  }))
  return { staged, destination: join(folder, "media", id), marks: stored }
})
