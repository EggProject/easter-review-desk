import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { basename } from "node:path"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import type { HtmlBundle, Shot } from "@easter-review-desk/domain-schemas/media"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Schema } from "effect"
import { queue } from "./queue.ts"
import { seedReviews } from "../../browser/review-flows/shared/seed.ts"
import { file, setClock, submitSample, type UploadFile } from "../../browser/app-routes/api.ts"
import { prototypeUploads, rasterFiles } from "../../browser/server-restart/prototype.ts"

const decode = Schema.decodeUnknownSync(Schema.Struct({
  issues: Schema.Array(Schema.Struct({ key: Schema.String, title: Schema.String })),
  reviews: Schema.Array(Review), submissions: Schema.Array(Submission),
}))

export async function samples() {
  return decode(JSON.parse(await readFile(new URL("../../../../test-kit/fixtures/prototype/snapshot.json", import.meta.url), "utf8")))
}

const sources = [
  new URL("../../../../test-kit/fixtures/prototype/media/picture-21.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-22.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-23.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-55.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-56.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-11.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-2.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-7.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-9.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-25.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-39.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-51.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-52.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-53.svg", import.meta.url),
  new URL("../../../../test-kit/fixtures/prototype/media/picture-54.svg", import.meta.url),
]

// Render the fixed assets together, once per worker. Give each upload its own bytes.
let pictures: ReadonlyMap<string, UploadFile> | undefined

function raster(src: string) {
  pictures ??= rasterFiles(sources)
  const picture = pictures.get(basename(src))
  if (!picture) throw new Error(`Missing queue asset ${src}`)
  return Buffer.from(picture.bytes)
}

function checkoutImage(asset: UploadFile) {
  if (asset.name !== "picture-13.png") return asset
  const bytes = execFileSync("bun", ["-e", `
    import sharp from "sharp"
    const image = sharp(await Bun.stdin.arrayBuffer()).resize(400, 515, { fit: "fill" })
    await Bun.write(Bun.stdout, await image.png().toBuffer())
  `], { cwd: import.meta.dirname, input: asset.bytes })
  return { ...asset, bytes }
}

export async function queueUploads(reviews: readonly Review[]) {
  return deskUploads(reviews.filter((r) => r.status === "waiting-user"))
}

export async function deskUploads(reviews: readonly Review[]) {
  const uploads = await prototypeUploads()
  return reviews.map((review) => {
    const built = uploads.find((item) => item.prototypeId === review.id)
    const { meta, files } = built ?? extraUpload(review)
    return { review, meta, files: review.id === "r-checkout1" ? files.map(checkoutImage) : files }
  })
}

function extraUpload(review: Review) {
  const files: UploadFile[] = []
  function state({ files: assets, entry }: HtmlBundle, folder: string, label: string) {
    for (const [name, content] of Object.entries(assets)) {
      files.push(file(`${folder}/${name}`, Buffer.from(content), "application/octet-stream"))
    }
    return { folder, label, entry }
  }
  function image({ src, width, commit }: Shot) {
    const path = basename(src, ".svg") + ".png"
    files.push(file(path, raster(src), "image/png"))
    return { path, width, commit }
  }
  const { sessionId, title, question, kind, issueKey, page, tags } = review
  const meta: UploadMeta = {
    sessionId, title, question, kind, issueKey, page, tags,
    options: review.options.map(({ id, label, description, recommended, shot, bundle }) => ({
      id, label, description, recommended,
      ...(shot && { image: image(shot) }),
      ...(bundle && { bundle: { flavor: bundle.flavor, widths: bundle.widths, states: [state(bundle, id, label)] } }),
    })),
  }
  if (review.kind === "html") {
    const [a, b] = review.panes
    if (!a || !b) throw new Error("Expected both cart states")
    const { flavor, widths } = a.bundle
    const html = { flavor, widths, states: [state(a.bundle, a.id, a.label), state(b.bundle, b.id, b.label)] as const }
    return { files, meta: { ...meta, html } }
  }
  if ("sides" in review) {
    return { files, meta: { ...meta, sides: review.sides.map(({ id, label, shots }) => ({ id, label, images: shots.map(image) })) } }
  }
  if (review.kind !== "variants") throw new Error(`Unexpected sample item ${review.id}`)
  return { files, meta: review.current ? { ...meta, current: image(review.current) } : meta }
}

export function queueImages(uploads: Awaited<ReturnType<typeof queueUploads>>) {
  function picture(key: string, number: number, width: number, height: number) {
    const name = `picture-${String(number)}.png`
    const asset = uploads.find(({ review }) => review.id === key)?.files.find((item) => item.name === name)
    if (!asset) throw new Error(`Missing ${key} image ${name}`)
    const source = new URL(`../../../../test-kit/fixtures/prototype/media/picture-${String(number)}.svg`, import.meta.url)
    return { bytes: asset.bytes, svg: readFileSync(source, "base64"), width, height }
  }
  const cart = [picture("r-cart", 15, 1440, 392), picture("r-cart", 16, 1440, 486)]
  return [
    picture("r-admin-batch", 24, 390, 470), picture("r-admin-batch", 25, 1440, 560),
    ...cart,
    picture("r-checkout1", 12, 1440, 593), picture("r-checkout1", 14, 1440, 515),
    ...cart,
  ]
}

export async function seedQueue(
  url: string, uploads: Awaited<ReturnType<typeof queueUploads>>, submissions: readonly Submission[],
) {
  const ids = await seedReviews(url, uploads)
  await seedSubmissions(url, submissions)
  await setClock(url, queue.clock)
  return ids
}

export async function seedSubmissions(url: string, submissions: readonly Submission[]) {
  for (const { pageUrl, pageTitle, sentAt, marks, sessionId } of submissions) {
    if (sessionId) continue
    await submitSample(url, { pageUrl, pageTitle, marks: marks.map(({ picture, note }) => ({
      note, picture: { ...picture, src: "data:image/png;base64," + raster(picture.src).toString("base64") },
    })) }, sentAt)
  }
}
