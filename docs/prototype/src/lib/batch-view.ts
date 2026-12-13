import type { BatchReview, Frame } from "./types"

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
