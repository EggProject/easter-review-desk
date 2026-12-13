import { useState } from "react"
import { selectedFrame, visibleFrames } from "@/lib/batch-view"
import type { BatchReview } from "@/lib/types"

export function useBatchFrames(review: BatchReview) {
  const [width, setWidth] = useState<number | "all">("all")
  const [selectedId, setSelectedId] = useState<string>()
  const frames = visibleFrames(review, width)
  const selected = selectedFrame(frames, selectedId)
  // The picture in the editor is held by its id. Chosen by the fallback only, it would give its place
  // to the next open picture the moment it gets a verdict, under the person's hands.
  if (selected && selected.id !== selectedId) setSelectedId(selected.id)
  const waiting = review.status === "waiting-user"

  return {
    width,
    frames,
    selected,
    waiting,
    select: setSelectedId,
    setWidth,
  }
}
