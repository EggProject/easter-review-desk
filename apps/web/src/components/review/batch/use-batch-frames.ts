import { config } from "@easter-review-desk/review-state/config"
import { useState } from "react"
import { openFrames, selectedFrame, visibleFrames } from "@easter-review-desk/review-state/lib/batch-view"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"

/**
 * The draft state of the batch editor place. The production batch detail owns it: a half-written
 * mark, note or edit anywhere on the screen keeps its picture in the editor, and while one is open
 * no other picture can be chosen and the width filter cannot move. Null: the editor is free.
 */
export type BatchEditorDraft = { frameId: string } | null

export function useBatchFrames(review: BatchReview, draft: BatchEditorDraft) {
  const [width, setWidth] = useState<number | "all">(() =>
    review.frames.some(({ shot }) => shot.width === config.batchWidth) ? config.batchWidth : "all"
  )
  const [selectedId, setSelectedId] = useState<string>()
  const frames = visibleFrames(review, width)
  const selected = selectedFrame(frames, draft?.frameId ?? selectedId)
  // The picture in the editor is held by its id. Chosen by the fallback only, it would give its place
  // to the next open picture the moment it gets a verdict, under the person's hands.
  if (selected && selected.id !== selectedId) setSelectedId(selected.id)
  const waiting = review.status === "waiting-user"
  const free = draft === null

  return {
    width,
    frames,
    selected,
    waiting,
    free,
    list: openFrames(frames, selected?.id),
    select: (id: string) => {
      if (free) setSelectedId(id)
    },
    setWidth: (value: number | "all") => {
      if (free) setWidth(value)
    },
  }
}
