import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { basename } from "node:path"
import { expect } from "@playwright/test"
import type { Review } from "@easter-review-desk-mcp/contract/domain/review"
import type { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { submitSample } from "../../../browser/app-routes/api.ts"
import { queueUploads, samples, seedQueue } from "../shell-navigation/uploads.ts"

export const htmlKeys = ["r-cart-html", "r-cart-old-new-html", "r-cart-layout-html"] as const

async function annotate(url: string, reviewId: string, review: Review) {
  const marks = review.markers.map(({ n, note, color, sideId, optionId, width, anchor }) => ({
    kind: review.kind, n, note, color, sideId, optionId, width, anchor,
  }))
  const response = await fetch(`${url}/api/reviews/${encodeURIComponent(reviewId)}/annotation`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ round: 1, marks }),
  })
  expect(response.status, await response.text()).toBe(200)
}

// One PNG per submission picture, rasterized from the prototype's own SVG: the product gets these bytes,
// and the checking prototype shows the same bytes in place of the SVG.
export function submissionPictures(submissions: readonly Submission[]) {
  return submissions.flatMap(({ marks }) => marks.map(({ picture: { src, width, height } }) => {
    const svg = readFileSync(new URL(`../../prototype/media/${basename(src)}`, import.meta.url))
    const png = execFileSync("bun", ["-e", `
      import sharp from "sharp"
      await Bun.write(Bun.stdout, await sharp(await Bun.stdin.arrayBuffer()).png().toBuffer())
    `], { cwd: new URL("../../../../../apps/server/", import.meta.url), input: svg })
    return { src, width, height, svg, png }
  }))
}

async function submit(url: string, submissions: readonly Submission[]) {
  const pictures = submissionPictures(submissions)
  for (const { pageUrl, pageTitle, sentAt, marks, sessionId, issueKey } of submissions) {
    await submitSample(url, {
      pageUrl, pageTitle, ...(sessionId !== undefined && { sessionId }), ...(issueKey !== undefined && { issueKey }),
      marks: marks.map(({ picture, note }) => {
        const png = pictures.find(({ src }) => src === picture.src)?.png
        if (!png) throw new Error(`Missing submission picture ${picture.src}`)
        return { note, picture: { ...picture, src: "data:image/png;base64," + png.toString("base64") } }
      }),
    }, sentAt)
  }
}

// Every prototype submission, the assigned one with its session and issue, goes in before the queue sets the clock.
export async function seedDesk(url: string) {
  const snapshot = await samples()
  await submit(url, snapshot.submissions)
  const ids = await seedQueue(url, await queueUploads(snapshot.reviews), [])
  for (const key of htmlKeys) {
    const review = snapshot.reviews.find(({ id }) => id === key)
    const reviewId = ids.get(key)
    if (!review || !reviewId) throw new Error(`Missing HTML sample ${key}`)
    await annotate(url, reviewId, review)
  }
  return { snapshot, ids }
}
