import type { Shot } from "@easter-review-desk/domain-schemas/media"
import type { ImageReview } from "@easter-review-desk/review-state/lib/image-view"
import { reviewExampleImage, reviewExampleNow, reviewExampleReview } from "./review-decisions.ts"

export function comparisonShot(id: string, width: 640 | 960, updated = false): Shot {
  const src = updated
    ? reviewExampleImage.replace(encodeURIComponent('width="176"'), encodeURIComponent('width="256"'))
    : reviewExampleImage
  return { id, width, measuredWidth: width, height: width * 9 / 16, capturedAt: reviewExampleNow, src, commit: id }
}

export const comparisonDetails = {
  id: reviewExampleReview.id,
  title: reviewExampleReview.title,
  question: reviewExampleReview.question,
  issueKey: reviewExampleReview.issueKey,
  sessionId: reviewExampleReview.sessionId,
  page: reviewExampleReview.page,
  tags: reviewExampleReview.tags,
  status: "waiting-user",
  createdAt: reviewExampleNow,
  rounds: [],
  comments: [],
  options: [],
} as const

export const imageComparison: ImageReview = {
  ...comparisonDetails,
  kind: "before-after",
  sides: [
    { id: "a", label: "Before", shots: [comparisonShot("original", 640), { ...comparisonShot("wide", 960), measuredWidth: 948 }] },
    { id: "b", label: "After", shots: [comparisonShot("updated", 640, true)] },
  ],
  markers: [{
    id: "title-note", n: 1, author: "agent", sideId: "b", width: 640,
    x: 0.18, y: 0.2, w: 0.45, h: 0.1, note: "Tighten spacing",
  }],
}
