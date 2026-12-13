import { useState } from "react"
import { selectedFrame, visibleFrames } from "@/lib/batch-view"
import type { BatchReview } from "@/lib/types"

export function useBatchFrames(review: BatchReview) {
  const [width, setWidth] = useState<number | "all">("all")
  const [selectedId, setSelectedId] = useState<string>()
  const frames = visibleFrames(review, width)
  const selected = selectedFrame(frames, selectedId)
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
