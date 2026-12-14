import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { Frame } from "@easter-review-desk-mcp/contract/domain/media"
import type { Review } from "./types"

/** One review of many same-kind pictures, walked one by one. */
export type BatchReview = Extract<Review, { kind: "batch" }>

/** The left list of a batch: the pictures still to look at, and the one in the editor until the person moves on. */
export function openFrames(frames: Frame[], selectedId?: string): Frame[] {
  return frames.filter((frame) => !frame.verdict || frame.id === selectedId)
}

export function decidedFrames(review: BatchReview): Frame[] {
  return review.frames.filter((frame) => frame.verdict)
}

export function batchWidths(review: BatchReview): number[] {
  return [...new Set(review.frames.map((frame) => frame.shot.width))].sort(
    (a, b) => a - b
  )
}

export function visibleFrames(
  review: BatchReview,
  width: number | "all"
): Frame[] {
  return review.frames.filter(
    (frame) => width === "all" || frame.shot.width === width
  )
}

export function nextOpenFrameId(
  frames: Frame[],
  afterId: string
): string | undefined {
  const index = frames.findIndex((frame) => frame.id === afterId)
  return (
    frames.slice(index + 1).find((frame) => !frame.verdict)?.id ??
    frames.slice(0, Math.max(0, index)).find((frame) => !frame.verdict)?.id
  )
}

export function selectedFrame(
  frames: Frame[],
  selectedId?: string
): Frame | undefined {
  return (
    frames.find((frame) => frame.id === selectedId) ??
    frames.find((frame) => !frame.verdict) ??
    frames[0]
  )
}

/** In full screen a batch shows the picture in the editor alone: no filter row and no list of pictures. */
export function batchChrome(maximized: boolean) {
  return { toolbar: !maximized, list: !maximized }
}

/** The marks of one picture of a batch, in the order they were made. */
export function markersOfFrame(
  review: BatchReview,
  frameId: string
): Marker[] {
  return review.markers
    .filter((mark) => mark.frameId === frameId)
    .sort((a, b) => a.n - b.n)
}

/** How far the walk of a batch is: its pictures, the verdicts already given and the ones still open. */
export function batchProgress(review: BatchReview): {
  total: number
  ok: number
  change: number
  open: number
} {
  const total = review.frames.length
  const ok = review.frames.filter((frame) => frame.verdict === "ok").length
  const change = review.frames.filter(
    (frame) => frame.verdict === "change"
  ).length
  return { total, ok, change, open: total - ok - change }
}
