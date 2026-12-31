import { member } from "../../../server/reviews/intake/assets.ts"
import { zipChunks } from "../../../server/uploads/archive/zip-writer.ts"
import { expect } from "@playwright/test"
import type { Review } from "@easter-review-desk/domain-schemas/review"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { file, postDecision, readDeskReviews, uploadReview, type UploadFile } from "../../app-routes/api.ts"

interface SampleUpload {
  readonly review: Review
  readonly meta: UploadMeta
  readonly files: readonly UploadFile[]
}

// All rounds of one sample send the same files. Build the multipart attachment
// once without launching a separate Bun process for each upload.
export function sampleFiles(files: readonly UploadFile[]): readonly UploadFile[] {
  if (files.length < 2) return files
  const chunks = zipChunks(files.map(({ name, bytes }) => member(name, bytes)))
  return [file("upload.zip", Buffer.concat([...chunks]), "application/zip")]
}

export async function seedReviews(url: string, uploads: readonly SampleUpload[]) {
  const ids = new Map<string, string>()
  for (const { review, meta, files } of uploads) {
    const attachments = sampleFiles(files)
    let reviewId: string | undefined
    for (const { n, at, summary, outcome, note } of review.rounds) {
      const saved = await uploadReview(url, { ...meta, reviewId, summary }, attachments, at)
      expect(saved.round).toBe(n)
      reviewId = saved.reviewId
      if (outcome) await postDecision(url, reviewId, { outcome, note: note ?? "" }, at)
    }
    if (!reviewId) throw new Error(`No round for ${review.id}`)
    ids.set(review.id, reviewId)
    for (const { author, text, at } of review.comments) {
      const response = await fetch(`${url}/api/reviews/${reviewId}/comments`, {
        method: "POST", headers: { "content-type": "application/json", "x-test-clock": at },
        body: JSON.stringify({ author, text }),
      })
      expect(response.status, await response.text()).toBe(200)
    }
  }
  const saved = await readDeskReviews(url)
  for (const { review } of uploads) {
    expect(saved.find((r) => r.id === ids.get(review.id))?.sessionId).toBe(review.sessionId)
  }
  return ids
}
