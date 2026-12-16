import { readFileSync } from "node:fs"
import { Schema } from "effect"
import ts from "typescript"
import { Review } from "@easter-review-desk-mcp/contract/domain/review"
import { shotAt, startWidth } from "../../../../apps/web/src/lib/image-view.ts"
import { sortReviews } from "../../../../apps/web/src/lib/review-logic.ts"
import { reviewShots, reviewThumbs } from "../../../../apps/web/src/lib/review-view.ts"
import { prototypePictures } from "../../browser/decision-history/cases.ts"

const directory = "packages/test-kit/fixtures/prototype/media/"
const mediaPrefix = "/api/media/"
const prototypeSnapshot = new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
const inboxSnapshot = new URL("../../browser/inbox/fixtures/snapshot.json", import.meta.url)
const decodeSnapshot = Schema.decodeUnknownSync(Schema.Struct({ reviews: Schema.Array(Review) }))

function mediaPath(src: string): string {
  if (!src.startsWith(mediaPrefix)) throw new Error(`Invalid fixture media path: ${src}`)
  return directory + src.slice(mediaPrefix.length)
}

function batchMarkingAssets(): string[] {
  // The upload reads the asset field of every entry in pictures before creating its archive.
  const text = readFileSync(new URL("../../browser/batch-marking/fixture.ts", import.meta.url), "utf8")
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

function variantsUploadAsset(): string {
  // The generated fixture fetches this file for its upload independently of the selected review.
  const source = readFileSync(new URL("../../browser/image-variants/fixture-source.ts", import.meta.url), "utf8")
  const picture = /^const PICTURE_PATH = "([^"]+)"$/m.exec(source)?.[1]
  if (picture === undefined) throw new Error("Missing image-variants upload picture")
  return directory + picture
}

export function fixtureAssets(suite: string, snapshotText?: string): string[] {
  if (suite === "ci-browser-smoke") {
    // The local headed capture opens the shared static page and loads its extension.
    return ["index.html", "style.css", "app.js", "extension/manifest.json", "extension/content.js", "extension/worker.js"]
      .map((file) => `packages/test-kit/browser/chrome-driver/${file}`)
  }
  if (suite === "batch-marking") return batchMarkingAssets()
  if (suite === "decision-history") return prototypePictures.map((file) => directory + file)
  if (suite === "inbox") {
    // The suite changes inbox scopes, exposing the rows from its own snapshot.
    const { reviews } = decodeSnapshot(JSON.parse(readFileSync(inboxSnapshot, "utf8")))
    return reviews.flatMap((review) => reviewThumbs(review, 2).map(({ src }) => mediaPath(src)))
  }
  if (!["app-shell", "chrome-app-launch", "image-pair", "image-variants", "batch-editor", "batch-results"].includes(suite)) {
    return []
  }
  const { reviews } = decodeSnapshot(JSON.parse(snapshotText ?? readFileSync(prototypeSnapshot, "utf8")))
  function review(id: string): Review {
    const result = reviews.find((entry) => entry.id === id)
    if (result === undefined) throw new Error(`Missing fixture review: ${id}`)
    return result
  }

  if (suite === "app-shell" || suite === "chrome-app-launch") {
    const waiting = reviews.filter(({ status }) => status === "waiting-user")
    const rows = waiting.flatMap((entry) => reviewThumbs(entry, 2))
    const initialPreview = sortReviews(waiting, "oldest").slice(0, 1)
    // App-shell also focuses rows while tabbing through the inbox after the J shortcut.
    const previews = suite === "app-shell" ? [...initialPreview, ...["r-cart", "r-audio", "r-carousel"].map(review)] : initialPreview
    return [...rows, ...previews.flatMap((entry) => reviewThumbs(entry, 4))].map(({ src }) => mediaPath(src))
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
      return [startWidth(entry), ...widths].flatMap((width) => entry.sides.flatMap((side) => {
        const shot = shotAt(side, width)
        return shot === undefined ? [] : [mediaPath(shot.src)]
      }))
    })
  }
  if (suite === "image-variants") {
    return [...reviewShots(review("r-carousel")).map(({ src }) => mediaPath(src)), variantsUploadAsset()]
  }

  const batch = review("r-admin-batch")
  if (batch.kind !== "batch") throw new Error("Expected batch frames for r-admin-batch")
  return batch.frames.filter(({ verdict }) => suite === "batch-results" || verdict === undefined)
    .map(({ shot }) => mediaPath(shot.src))
}
