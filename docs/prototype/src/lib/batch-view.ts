import type { BatchReview, DeskAction, Frame, MarkColor, Marker } from "./types"

/** What saving the change form of a picture sends. The note belongs to the frame when one is drawn, and to the whole picture otherwise. */
export function frameChangeAction(
  reviewId: string,
  frameId: string,
  draft: {
    note: string
    color: MarkColor
    rect: Pick<Marker, "x" | "y" | "w" | "h"> | null
  }
): DeskAction | null {
  if (!draft.note.trim()) return null
  if (draft.rect)
    return {
      type: "add-marker",
      reviewId,
      marker: { ...draft.rect, note: draft.note, color: draft.color, frameId },
    }
  return {
    type: "set-frame-verdict",
    reviewId,
    frameId,
    verdict: "change",
    note: draft.note,
  }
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
