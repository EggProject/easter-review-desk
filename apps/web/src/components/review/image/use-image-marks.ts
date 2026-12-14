import { useEffect, useState } from "react"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { Side } from "@easter-review-desk-mcp/contract/domain/media"
import { useReportDraft } from "@/components/review/leave-guard"
import type { MarkerRect } from "@/components/review/marks/picture-mark-overlay"
import {
  draftAfterDrag,
  markersFor,
  viewShowsMarks,
  type ImageReview,
  type ImageView,
} from "@/lib/image-view"
import { markControls } from "@/lib/mark-view"
import { defaultMarkColor } from "@/lib/mark-colors"
import type { MarkColor, MarkShape } from "@easter-review-desk-mcp/contract/domain/mark"
import { saveImageMark } from "./image-mark-request"

type MarkerDraft = MarkerRect & {
  sideId: Side["id"]
  note: string
  color: MarkColor
  shape: MarkShape
}

export function useImageMarks(
  review: ImageReview,
  width: number,
  view: ImageView
) {
  const [visible, setVisible] = useState(true)
  const [drawing, setDrawing] = useState(false)
  const [selectedId, select] = useState<string>()
  const [draft, setDraft] = useState<MarkerDraft | null>(null)
  const [markers, setMarkers] = useState<readonly Marker[]>(review.markers)
  useEffect(() => {
    setMarkers(review.markers)
  }, [review.markers])
  const { canDraw, canToggleVisible } = markControls({
    showable: viewShowsMarks(view),
    markable: review.status === "waiting-user",
    visible,
    drawing,
  })
  useReportDraft(canDraw && drawing && draft ? "draft" : null)

  function clearDraft() {
    setDraft(null)
  }

  function toggleDrawing(pressed: boolean) {
    setDrawing(pressed)
    clearDraft()
  }

  function finishDrag(sideId: Side["id"], rect: MarkerRect | null) {
    if (!rect) return
    setDraft((current) => ({
      ...draftAfterDrag(current, rect),
      color: current?.color ?? defaultMarkColor,
      shape: current?.shape ?? "rect",
      sideId,
    }))
  }

  function setNote(note: string) {
    setDraft((current) => current && { ...current, note })
  }

  function setColor(color: MarkColor) {
    setDraft((current) => current && { ...current, color })
  }

  function setShape(shape: MarkShape) {
    setDraft((current) => current && { ...current, shape })
  }

  async function save() {
    if (!canDraw || !drawing || !draft?.note.trim()) return
    const request: SaveMarkRequest = {
      kind: review.kind,
      author: "user",
      sideId: draft.sideId,
      width,
      x: draft.x,
      y: draft.y,
      w: draft.w,
      h: draft.h,
      color: draft.color,
      shape: draft.shape,
      note: draft.note,
    }
    try {
      const saved = await saveImageMark(review.id, request)
      setMarkers((current) => [...current, saved])
      toggleDrawing(false)
    } catch (error) {
      console.error("Could not save the mark", error)
    }
  }

  const markedReview: ImageReview = { ...review, markers }
  return {
    visible,
    setVisible,
    drawing,
    toggleDrawing,
    canDraw,
    canToggleVisible,
    selectedId,
    select,
    draft,
    finishDrag,
    setNote,
    setColor,
    setShape,
    save,
    bySide: {
      a: markersFor(markedReview, "a", width),
      b: markersFor(markedReview, "b", width),
    },
  }
}

export type ImageMarks = ReturnType<typeof useImageMarks>
