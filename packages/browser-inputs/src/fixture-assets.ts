import { readFileSync } from "node:fs"
import { Schema } from "effect"
import ts from "typescript"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { prototypePictures } from "@easter-review-desk/test-fixtures/browser/decision-history/cases"

const directory = "packages/test-kit/fixtures/prototype/media/"
const mediaPrefix = "/api/media/"
const prototypeSnapshot = new URL("../../test-kit/fixtures/prototype/snapshot.json", import.meta.url)
const inboxSnapshot = new URL("../../test-kit/browser/inbox/fixtures/snapshot.json", import.meta.url)
const decodeSnapshot = Schema.decodeUnknownSync(Schema.Struct({ reviews: Schema.Array(Review) }))

// Read the display limits which decide how many files the inbox actually requests.
const { thumbnails } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  thumbnails: Schema.Struct({ list: Schema.Int, preview: Schema.Int, perSide: Schema.Int, minimum: Schema.Int }),
})))(readFileSync(new URL("../../../apps/web/config.json", import.meta.url), "utf8"))

function pictures(review: Review) {
  if ("sides" in review) return review.sides.toSorted((a, b) => a.id.localeCompare(b.id))
    .flatMap(side => side.shots.toSorted((a, b) => b.width - a.width).slice(0, thumbnails.perSide))
  if (review.kind === "variants") return [
    ...(review.current ? [review.current] : []),
    ...review.options.flatMap(option => option.shot ? [option.shot] : []),
  ]
  if (review.kind === "batch") return review.frames.map(frame => frame.shot)
  return []
}

function preview(review: Review, size: number) {
  return pictures(review).slice(0, Math.max(thumbnails.minimum, size))
}

function mediaPath(src: string): string {
  if (!src.startsWith(mediaPrefix)) throw new Error(`Invalid fixture media path: ${src}`)
  return directory + src.slice(mediaPrefix.length)
}

function batchMarkingAssets(text: string): string[] {
  // The upload reads the asset field of every entry in pictures before creating its archive.
  const syntax = ts.createSourceFile("fixture.ts", text, ts.ScriptTarget.Latest)
  const pictures = syntax.statements.filter(ts.isVariableStatement)
    .flatMap(({ declarationList }) => [...declarationList.declarations])
    .find(({ name }) => ts.isIdentifier(name) && name.text === "pictures")?.initializer
  if (pictures === undefined || !ts.isAsExpression(pictures) || !ts.isArrayLiteralExpression(pictures.expression)) {
    throw new Error("Missing batch-marking pictures")
  }
  return pictures.expression.elements.map((entry) => {
    const asset = ts.isObjectLiteralExpression(entry) && entry.properties.find((property) =>
      property.name?.getText(syntax) === "asset")
    if (!asset || !ts.isPropertyAssignment(asset) || !ts.isStringLiteral(asset.initializer)) {
      throw new Error("Missing batch-marking asset")
    }
    return directory + asset.initializer.text
  })
}

function variantsUploadAsset(source: string): string {
  // The generated fixture fetches this file for its upload independently of the selected review.
  const picture = /^const PICTURE_PATH = "([^"]+)"$/m.exec(source)?.[1]
  if (picture === undefined) throw new Error("Missing image-variants upload picture")
  return directory + picture
}

export function fixtureAssets(suite: string, snapshotText?: string, uploadSource = ""): string[] {
  if (suite === "ci-browser-smoke") {
    // The local headed capture opens the shared static page and loads its extension.
    return ["index.html", "style.css", "app.js", "extension/manifest.json", "extension/content.js", "extension/worker.js"]
      .map((file) => `packages/test-kit/browser/chrome-driver/${file}`)
  }
  if (suite === "batch-marking") return batchMarkingAssets(uploadSource)
  if (suite === "decision-history") return prototypePictures.map((file) => directory + file)
  if (suite === "inbox") {
    // The suite changes inbox scopes, exposing the rows from its own snapshot.
    const { reviews } = decodeSnapshot(JSON.parse(readFileSync(inboxSnapshot, "utf8")))
    return reviews.flatMap((review) => preview(review, thumbnails.list).map(({ src }) => mediaPath(src)))
  }
  if (!["app-shell", "image-pair", "image-variants", "batch-editor", "batch-results"].includes(suite)) {
    return []
  }
  const { reviews } = decodeSnapshot(JSON.parse(snapshotText ?? readFileSync(prototypeSnapshot, "utf8")))
  function review(id: string): Review {
    const result = reviews.find((entry) => entry.id === id)
    if (result === undefined) throw new Error(`Missing fixture review: ${id}`)
    return result
  }

  if (suite === "app-shell") {
    const waiting = reviews.filter(({ status }) => status === "waiting-user")
    const rows = waiting.flatMap((entry) => preview(entry, thumbnails.list))
    const initialPreview = waiting.toSorted((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(0, 1)
    // App-shell also focuses rows while tabbing through the inbox after the J shortcut.
    const previews = [...initialPreview, ...["r-cart", "r-audio", "r-carousel"].map(review)]
    return [...rows, ...previews.flatMap((entry) => preview(entry, thumbnails.preview))].map(({ src }) => mediaPath(src))
  }
  if (suite === "image-pair") {
    // Include the initial width and the widths exercised by the fit, warning and mark tests.
    const cases = [
      { id: "r-price", widths: [390, 768, 1440] },
      { id: "r-checkout1", widths: [390, 1440] },
      { id: "r-cart", widths: [] },
      { id: "r-menu", widths: [] },
    ]
    return cases.flatMap(({ id, widths }) => {
      const entry = review(id)
      if (!("sides" in entry)) throw new Error(`Expected image sides for ${id}`)
      const marker = entry.markers.toSorted((a, b) => a.n - b.n).find(item => item.width !== undefined)
      const initial = marker?.width ?? Math.min(...entry.sides.flatMap(side => side.shots.map(shot => shot.width)))
      return [initial, ...widths].flatMap((width) => entry.sides.flatMap((side) => {
        const shot = side.shots.find(item => item.width === width)
        return shot === undefined ? [] : [mediaPath(shot.src)]
      }))
    })
  }
  if (suite === "image-variants") {
    return [...pictures(review("r-carousel")).map(({ src }) => mediaPath(src)), variantsUploadAsset(uploadSource)]
  }

  const batch = review("r-admin-batch")
  if (batch.kind !== "batch") throw new Error("Expected batch frames for r-admin-batch")
  return batch.frames.filter(({ verdict }) => suite === "batch-results" || verdict === undefined)
    .map(({ shot }) => mediaPath(shot.src))
}
