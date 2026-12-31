import { member } from "../../../../../apps/server/test/reviews/intake/assets.ts"
import { zipChunks } from "../../../../../apps/server/test/uploads/archive/zip-writer.ts"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { cp, mkdtemp, rm } from "node:fs/promises"
import { buildAppBundle } from "../../app-routes/bundle.ts"
import { expect } from "@playwright/test"
import { test as base } from "../../../src/browser/pinned-theme.ts"
import type { Review } from "@easter-review-desk/domain-schemas/review"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { file, setClock, postDecision, readDeskReviews, uploadReview, type UploadFile } from "../../app-routes/api.ts"
import { startDeskServer } from "../../app-routes/server.ts"

export function deskTest(browser = base) {
  return browser.extend<{ deskUrl: string }, { bundle: string }>({
    bundle: [async ({}, use) => {
      const folder = await buildAppBundle()
      try {
        await use(folder)
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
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
}

export async function useDeskCopy(bundle: string, template: string, clock: string, use: (url: string) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), "desk-copy-"))
  try {
    await cp(template, folder, { recursive: true })
    const server = await startDeskServer(bundle, folder)
    try {
      await setClock(server.url, clock)
      await use(server.url)
    } finally {
      await server.stop()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

// Replay the sample through the real API once per worker. Only copy a
// closed store, including media and the PostgreSQL archive, into a private desk.
export function seededTest<A>(populate: (url: string) => Promise<A>, clock: string, browser = base) {
  return deskTest(browser).extend<{ seed: A }, { template: { folder: string; data: A } }>({
    template: [async ({ bundle }, use) => {
      const folder = await mkdtemp(join(tmpdir(), "desk-template-"))
      try {
        const server = await startDeskServer(bundle, folder)
        const data = await populate(server.url).finally(server.stop)
        await use({ folder, data })
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
    }, { scope: "worker" }],
    seed: async ({ template }, use) => { await use(template.data) },
    deskUrl: async ({ bundle, template }, use) => { await useDeskCopy(bundle, template.folder, clock, use) },
  })
}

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
