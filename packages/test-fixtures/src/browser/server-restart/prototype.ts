import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { basename } from "node:path"
import { fileURLToPath } from "node:url"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import { Review } from "@easter-review-desk/domain-schemas/review"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Schema } from "effect"
import { suite } from "./config.ts"
import { file, type UploadFile } from "../app-routes/api.ts"

export const prototypeIds = [
  "r-price", "r-checkout1", "r-cart", "r-menu", "r-carousel",
  "r-shipping-text", "r-skeleton-video", "r-admin-batch", "r-cart-html",
] as const

const snapshot = new URL("../../../../test-kit/fixtures/prototype/snapshot.json", import.meta.url)
const pictures = [
  new URL("../../../../test-kit/fixtures/prototype/media/picture-1.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-2.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-3.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-4.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-5.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-6.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-7.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-8.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-9.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-10.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-11.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-12.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-13.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-14.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-15.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-16.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-17.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-18.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-19.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-20.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-24.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-25.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-26.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-27.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-28.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-29.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-30.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-31.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-32.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-33.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-34.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-35.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-36.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-37.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-38.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-39.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-40.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-41.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-42.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-43.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-44.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-45.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-46.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-47.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-48.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-49.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-50.svg", import.meta.url),
]
const recording = new URL("../../../../test-kit/fixtures/prototype/media/recording.mp4", import.meta.url)
const decodeSnapshot = Schema.decodeUnknownSync(Schema.Struct({ reviews: Schema.Array(Review) }))
const decodePictures = Schema.decodeUnknownSync(Schema.Array(Schema.String))

export function rasterFiles(assets: readonly URL[]) {
  const sources = assets.map((asset) => fileURLToPath(asset))
  const program = `
import sharp from "sharp"
const sources = ${JSON.stringify(sources)}
const pngs = await Promise.all(sources.map(async (path) =>
  (await sharp(path).png().toBuffer()).toString("base64")))
console.log(JSON.stringify(pngs))
`
  const pngs = decodePictures(JSON.parse(execFileSync("bun", ["-e", program], {
    cwd: import.meta.dirname, encoding: "utf8", maxBuffer: suite.prototypeMaxBufferBytes,
  })))
  return new Map(sources.map((source, index) => {
    const name = basename(source)
    const png = pngs[index]
    if (png === undefined) throw new Error(`Missing raster for ${name}`)
    return [name, file(name.replace(/\.svg$/u, ".png"), Buffer.from(png, "base64"), "image/png")] as const
  }))
}

async function toUpload(review: Review, pictures: ReadonlyMap<string, UploadFile>) {
  const { sessionId, title, question, kind, issueKey, page, tags } = review
  const files = new Map<string, UploadFile>()
  const image = ({ src, width, commit }: Shot) => {
    const asset = pictures.get(basename(src))
    if (asset === undefined) throw new Error(`Missing prototype picture ${src}`)
    files.set(asset.name, asset)
    return { path: asset.name, width, commit }
  }
  const options = review.options.map(({ id, label, description, recommended, shot }) => ({
    id, label, description, recommended, ...(shot === undefined ? {} : { image: image(shot) }),
  }))
  const meta = { sessionId, title, question, kind, issueKey, page, tags, options }
  let upload: UploadMeta = meta
  if ("sides" in review) {
    upload = { ...meta, sides: review.sides.map(({ id, label, shots }) => ({ id, label, images: shots.map(image) })) }
  } else if (review.kind === "variants" && review.current !== undefined) {
    upload = { ...meta, current: image(review.current) }
  } else if (review.kind === "text") {
    upload = { ...meta, before: review.before, after: review.after }
  } else if (review.kind === "video") {
    const src = basename(review.src)
    if (src !== "recording.mp4") throw new Error(`Unexpected prototype recording ${src}`)
    files.set(src, file(src, await readFile(recording), "video/mp4"))
    upload = { ...meta, src }
  } else if (review.kind === "batch") {
    upload = { ...meta, frames: review.frames.map(({ id, page, shot }) => ({ id, page, image: image(shot) })) }
  } else if (review.kind === "html") {
    const pane = review.panes[0]
    if (review.panes.length !== 1 || pane === undefined) throw new Error("Expected the single prototype cart pane")
    const { entry, flavor, widths } = pane.bundle
    for (const [name, content] of Object.entries(pane.bundle.files)) {
      files.set(name, file(name, Buffer.from(content), "application/octet-stream"))
    }
    upload = { ...meta, html: { flavor, widths, states: [{ label: pane.label, folder: "", entry }] } }
  }
  return { meta: upload, files: [...files.values()] }
}

export async function prototypeUploads() {
  const { reviews } = decodeSnapshot(JSON.parse(await readFile(snapshot, "utf8")))
  const files = rasterFiles(pictures)
  return Promise.all(prototypeIds.map(async (prototypeId) => {
    const review = reviews.find(({ id }) => id === prototypeId)
    if (review === undefined) throw new Error(`Missing prototype review ${prototypeId}`)
    return { prototypeId, ...await toUpload(review, files) }
  }))
}
