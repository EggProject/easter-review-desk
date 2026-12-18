import { existsSync } from "node:fs"
import { cp, mkdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { expect, test as base } from "@playwright/test"
import type { Review } from "@easter-review-desk-mcp/contract/domain/review"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { postDecision, readDeskReviews, uploadReview, type UploadFile } from "../../app-routes/api.ts"
import { buildAppBundle } from "../../app-routes/bundle.ts"
import { startDeskServer } from "../../app-routes/server.ts"

const parity = base.extend<{ deskUrl: string }, { bundle: string }>({
  bundle: [async ({}, use, { project }) => {
    // The extension fixtures can restart the single worker. Playwright cleans outputDir once per run.
    const bundle = join(project.outputDir, "parity-web")
    if (!existsSync(bundle)) {
      await mkdir(project.outputDir, { recursive: true })
      // The build lands in the OS temp dir, which is another filesystem than outputDir in the CI container, so rename fails with EXDEV.
      const built = await buildAppBundle()
      await cp(built, bundle, { recursive: true })
      await rm(built, { recursive: true, force: true })
    }
    await use(bundle)
  }, { scope: "worker" }],
  deskUrl: async ({ bundle }, use) => {
    const server = await startDeskServer(bundle)
    try {
      await use(server.url)
    } finally {
      await server.stop()
    }
  },
})

export function deskTest() {
  return parity
}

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
