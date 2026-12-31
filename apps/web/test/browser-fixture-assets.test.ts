import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { fixtureAssets } from "@easter-review-desk/browser-inputs/fixture-assets"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { config } from "@easter-review-desk/review-state/config"
import { shotAt, startWidth } from "@easter-review-desk/review-state/lib/image-view"
import { sortReviews } from "@easter-review-desk/review-state/lib/review-logic"
import { reviewShots, reviewThumbs } from "@easter-review-desk/review-state/lib/review-view"

const snapshot = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ reviews: Schema.Array(Review) })))
const fixtures = new URL("../../../packages/test-kit/", import.meta.url)
const { reviews } = snapshot(readFileSync(new URL("fixtures/prototype/snapshot.json", fixtures), "utf8"))
const { thumbnails } = config

function review(id: string) {
  const match = reviews.find(entry => entry.id === id)
  if (!match) throw new Error("Missing review " + id)
  return match
}

function asset({ src }: { src: string }) {
  return src.replace("/api/media/", "packages/test-kit/fixtures/prototype/media/")
}

it.effect("matches the real list and keyboard preview thumbnails in the browser inputs", () => Effect.sync(() => {
  const inbox = snapshot(readFileSync(new URL("browser/inbox/fixtures/snapshot.json", fixtures), "utf8"))
  const list = (entry: Review) => reviewThumbs(entry, thumbnails.list)
  expect(fixtureAssets("inbox", thumbnails)).toEqual(inbox.reviews.flatMap(list).map(asset))
  const waiting = reviews.filter(entry => entry.status === "waiting-user")
  const previews = [...sortReviews(waiting, "oldest").slice(0, 1), ...["r-cart", "r-audio", "r-carousel"].map(review)]
  const pictures = [...waiting.flatMap(list), ...previews.flatMap(entry => reviewThumbs(entry, thumbnails.preview))]
  expect(fixtureAssets("app-shell", thumbnails)).toEqual(pictures.map(asset))
}))

it.effect("includes both sides at the opening width and every width exercised by the pair viewer", () => Effect.sync(() => {
  const cases = [
    { id: "r-price", widths: [390, 768, 1440] },
    { id: "r-checkout1", widths: [390, 1440] },
    { id: "r-cart", widths: [] },
    { id: "r-menu", widths: [] },
  ]
  const pictures = cases.flatMap(({ id, widths }) => {
    const pair = review(id)
    if (!("sides" in pair)) throw new Error("Missing sides for " + id)
    return [startWidth(pair), ...widths].flatMap(width => pair.sides.flatMap(side => {
      const shot = shotAt(side, width)
      return shot ? [asset(shot)] : []
    }))
  })
  expect(fixtureAssets("image-pair", thumbnails)).toEqual(pictures)
}))

it.effect("keeps all carousel shots and the independently uploaded picture", () => Effect.sync(() => {
  const upload = 'const PICTURE_PATH = "upload.svg"'
  expect(fixtureAssets("image-variants", thumbnails, undefined, upload)).toEqual([
    ...reviewShots(review("r-carousel")).map(asset), "packages/test-kit/fixtures/prototype/media/upload.svg",
  ])
}))
