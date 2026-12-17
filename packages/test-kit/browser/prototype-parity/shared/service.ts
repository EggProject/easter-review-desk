import { expect } from "@playwright/test"
import type { Review } from "@easter-review-desk-mcp/contract/domain/review"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { postDecision, readDeskReviews, uploadReview, type UploadFile } from "../../app-routes/api.ts"

export { deskTest } from "../../app-routes/harness.ts"

interface SampleUpload {
  readonly review: Review
  readonly meta: UploadMeta
  readonly files: readonly UploadFile[]
}

export async function seedReviews(url: string, uploads: readonly SampleUpload[]) {
  const ids = new Map<string, string>()
  for (const { review, meta, files } of uploads) {
    let reviewId: string | undefined
    for (const { n, at, summary, outcome, note } of review.rounds) {
      const saved = await uploadReview(url, { ...meta, reviewId, summary }, files, at)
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
