import { readFileSync } from "node:fs"
import { basename } from "node:path"
import { expect } from "@playwright/test"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { batch } from "./batch.ts"
import { queueUploads, samples, seedQueue } from "../shell-navigation/uploads.ts"
import { readDeskReviews } from "../../browser/app-routes/api.ts"

export async function batchUpload() {
  const snapshot = await samples()
  const uploads = await queueUploads(snapshot.reviews)
  const sample = snapshot.reviews.find((review) => review.id === batch.review)
  if (!sample || sample.kind !== "batch") throw new Error("Missing batch sample")
  const markers = sample.markers.map(({ n, author, x, y, w, h, note, frameId }) => ({
    n, author, x, y, w, h, note, ...(frameId === undefined ? {} : { frameId }),
  }))
  return {
    snapshot, sample,
    uploads: uploads.map((upload) => upload.review.id === batch.review
      ? { ...upload, meta: { ...upload.meta, markers } satisfies UploadMeta }
      : upload),
  }
}

export type BatchUpload = Awaited<ReturnType<typeof batchUpload>>

export async function seedBatch(url: string, { snapshot, sample, uploads }: BatchUpload) {
  const ids = await seedQueue(url, uploads, snapshot.submissions)
  const reviewId = ids.get(batch.review)
  if (!reviewId) throw new Error("No saved batch review")
  for (const frameId of batch.approved) {
    const response = await fetch(`${url}/api/reviews/${reviewId}/frames/${frameId}`, {
      method: "PATCH", headers: { "content-type": "application/json", "x-test-clock": batch.clock },
      body: JSON.stringify({ verdict: "ok" }),
    })
    expect(response.status, await response.text()).toBe(200)
  }
  const initial = await readBatch(url, reviewId)
  expect(initial.frames).toHaveLength(26)
  expect(initial.frames.map(({ id }) => id)).toEqual(sample.frames.map(({ id }) => id))
  expect(initial.frames.filter(({ verdict }) => verdict !== undefined).map(({ id, verdict }) => [id, verdict]))
    .toEqual(batch.approved.map((id) => [id, "ok"]))
  expect(initial.markers).toHaveLength(1)
  expect(initial.markers).toEqual([{ ...sample.markers[0], id: "agent-1-1" }])
  return { reviewId }
}

export async function readBatch(url: string, reviewId: string) {
  const review = (await readDeskReviews(url)).find((item) => item.id === reviewId)
  if (!review || review.kind !== "batch") throw new Error("Missing stored batch")
  return review
}

function svgSize(svg: string) {
  const root = /<svg\b[^>]*>/.exec(svg)?.[0] ?? ""
  const width = /\swidth="(\d+)"/.exec(root)?.[1]
  const height = /\sheight="(\d+)"/.exec(root)?.[1]
  if (!width || !height) throw new Error("Missing SVG size")
  return { width: Number(width), height: Number(height) }
}

export function batchPictures({ uploads, sample }: BatchUpload) {
  const upload = uploads.find(({ review }) => review.id === batch.review)
  if (!upload) throw new Error("Missing batch upload")
  return sample.frames.map((frame) => {
    const name = basename(frame.shot.src, ".svg") + ".png"
    const png = upload.files.find((item) => item.name === name)
    if (!png) throw new Error(`Missing ${name}`)
    const bytes = Buffer.from(png.bytes)
    const svg = readFileSync(new URL(`../../../../test-kit/fixtures/prototype/media/${basename(frame.shot.src)}`, import.meta.url), "base64")
    const { width, height } = frame.shot
    const sizes = [svgSize(Buffer.from(svg, "base64").toString("utf8")), { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }]
    for (const size of sizes) {
      if (size.width !== width || size.height !== height) throw new Error(`Wrong natural size of ${frame.id}`)
    }
    return { id: frame.id, alt: `${frame.page}, ${String(width)} px`, width, height, svg, png: bytes.toString("base64") }
  })
}
