import { useState } from "react"
import { selectedFrame, visibleFrames } from "@/lib/batch-view"
import type { BatchReview } from "@/lib/types"

export function useBatchFrames(review: BatchReview) {
  const [width, setWidth] = useState<number | "all">("all")
  const [selectedId, setSelectedId] = useState<string>()
  const [markingId, setMarkingId] = useState<string>()
  const frames = visibleFrames(review, width)
  const selected = selectedFrame(frames, selectedId)
  const waiting = review.status === "waiting-user"
  const marking = waiting && selected !== undefined && markingId === selected.id

  function select(id: string) {
    if (id !== selected?.id) setMarkingId(undefined)
    setSelectedId(id)
  }

  function changeWidth(value: number | "all") {
    const next = selectedFrame(visibleFrames(review, value), selectedId)
    if (next?.id !== selected?.id) setMarkingId(undefined)
    setWidth(value)
  }

  function setMarking(pressed: boolean) {
    if (pressed && selected) setSelectedId(selected.id)
    setMarkingId(pressed ? selected?.id : undefined)
  }

  return {
    width,
    frames,
    selected,
    waiting,
    marking,
    select,
    changeWidth,
    setMarking,
  }
}
