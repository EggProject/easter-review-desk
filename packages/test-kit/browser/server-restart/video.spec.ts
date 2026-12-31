import { authenticate, deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { suite } from "@easter-review-desk/test-fixtures/browser/server-restart/config"
import { mkdir, readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { Schema } from "effect"
import { expect, type Page } from "@playwright/test"
import { test, pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { readDeskReviews, sha256 } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { withServer } from "./server.ts"

const recording = new URL("../../fixtures/prototype/media/recording.mp4", import.meta.url)
const evidence = new URL(`../../../../docs/evidence/${suite.videoDirectory}`, import.meta.url)
const meta = {
  sessionId: "video-restart", issueKey: "VIDEO", page: "Recording", title: "Video playback after restart",
  question: "Does the recording play?", kind: "video", tags: [],
}

async function play(page: Page, origin: string, reviewId: string, expectedHash: string) {
  const snapshot = (await readDeskReviews(origin)).find(({ id }) => id === reviewId)
  if (snapshot?.kind !== "video") throw new Error("Missing video in the full snapshot")
  const source = new URL(snapshot.src, origin).href
  const media = await deskFetch(source)
  expect(media.status).toBe(200)
  const hash = sha256(new Uint8Array(await media.arrayBuffer()))
  expect(hash).toBe(expectedHash)

  await page.goto(`${origin}/?review=${encodeURIComponent(reviewId)}`)
  const video = page.locator("video")
  await expect(video).toBeVisible()
  expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true)
  await page.locator('[data-slot="media-player-play"]').click()
  const frames = await video.evaluate((element: HTMLVideoElement) => new Promise<readonly [number, number]>((resolve) => {
    element.requestVideoFrameCallback((_, first) => {
      element.requestVideoFrameCallback((_, second) => {
        resolve([first.mediaTime, second.mediaTime])
      })
    })
  }))
  expect(frames[1]).toBeGreaterThan(frames[0])
  expect(await video.evaluate((element: HTMLVideoElement) => element.currentSrc)).toBe(source)
  return { hash, frames }
}

test("plays the same raw video after restarting the production server", async ({ page, browser }) => {
  await withServer(async (origin, restart) => {
    await authenticate(page.context(), origin)
    const bytes = await readFile(recording)
    const body = new FormData()
    body.set("meta", JSON.stringify(meta))
    body.set("file", new Blob([bytes], { type: "video/mp4" }), "recording.mp4")
    const response = await deskFetch(`${origin}/api/reviews/`, {
      method: "POST", headers: { "x-review-desk": "1" }, body,
    })
    const result = await response.text()
    expect(response.status, result).toBe(200)
    const { reviewId, round } = Schema.decodeUnknownSync(UploadResponse)(JSON.parse(result))
    expect(round).toBe(1)
    const expectedHash = sha256(bytes)
    const before = await play(page, origin, reviewId, expectedHash)
    await restart()
    const fresh = await browser.newPage()
    try {
      await pinTheme(fresh)
      await authenticate(fresh.context(), origin)
      const after = await play(fresh, origin, reviewId, expectedHash)
      console.log(JSON.stringify({ chrome: browser.version(), reviewId, before, after }))
      await mkdir(evidence, { recursive: true })
      await fresh.screenshot({ path: fileURLToPath(new URL("video-after.png", evidence)) })
    } finally {
      await fresh.close()
    }
  })
})
