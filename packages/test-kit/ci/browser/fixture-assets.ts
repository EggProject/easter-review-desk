import { readFileSync } from "node:fs"
import { Schema } from "effect"

const directory = "packages/test-kit/fixtures/prototype/media/"
const snapshot = new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
const decodeBatch = Schema.decodeUnknownSync(Schema.Struct({
  frames: Schema.Array(Schema.Struct({
    verdict: Schema.optional(Schema.String),
    shot: Schema.Struct({ src: Schema.String }),
  })),
}))
const decodeSnapshot = Schema.decodeUnknownSync(Schema.Struct({
  reviews: Schema.Array(Schema.Struct({ id: Schema.String, frames: Schema.optional(Schema.Unknown) })),
}))

// These routes are lazy. The served directory also contains files that Chrome never requests.
const inboxThumbnails = [5, 10, 12, 14, 15, 16, 17, 20, 21, 23, 24, 25, 26, 27, 50]
const requestedPictures = new Map<string, readonly number[]>([
  ["app-shell", [...inboxThumbnails, 18, 19, 22]],
  ["chrome-app-launch", inboxThumbnails],
  ["batch-marking", [24, 25, 26]],
  ["decision-history", [2, 7]],
  ["image-pair", [2, 3, 5, 7, 8, 10, 11, 12, 13, 14, 15, 16, 50]],
  ["image-variants", [17, 18, 19, 20]],
  ["inbox", [2, 5, 7, 9, 10, 12, 13, 14, 50, 52, 53, 54]],
])

export function fixtureAssets(suite: string): string[] {
  if (suite === "ci-browser-smoke") {
    // The local headed capture opens the shared static page and loads its extension.
    return ["index.html", "style.css", "app.js", "extension/manifest.json", "extension/content.js", "extension/worker.js"]
      .map((file) => `packages/test-kit/browser/chrome-driver/${file}`)
  }
  if (suite === "batch-editor" || suite === "batch-results") {
    const data = decodeSnapshot(JSON.parse(readFileSync(snapshot, "utf8")))
    const batch = decodeBatch(data.reviews.find(({ id }) => id === "r-admin-batch"))
    return batch.frames.filter(({ verdict }) => suite === "batch-results" || verdict === undefined).map(({ shot }) => {
      if (!shot.src.startsWith("/api/media/")) throw new Error(`Invalid batch media path: ${shot.src}`)
      return directory + shot.src.slice("/api/media/".length)
    })
  }
  return (requestedPictures.get(suite) ?? []).map((number) => `${directory}picture-${String(number)}.svg`)
}
