import { useReportDraft } from "@/components/review/leave-guard"
import { useState } from "react"
import type { MarkerRect } from "@/components/review/marks/picture-mark-overlay"
import { useDesk } from "@/lib/desk-context"
import { draftAfterDrag, markersFor, viewShowsMarks } from "@/lib/image-view"
import { markControls } from "@/lib/mark-view"
import { defaultMarkColor } from "@/lib/mark-colors"
import type { MarkColor, MarkShape, ImageReview, Side } from "@/lib/types"
import type { ImageView } from "./image-toolbar"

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
  const { dispatch } = useDesk()
  const [visible, setVisible] = useState(true)
  const [drawing, setDrawing] = useState(false)
  const [selectedId, select] = useState<string>()
  const [draft, setDraft] = useState<MarkerDraft | null>(null)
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

  function save() {
    if (!canDraw || !drawing || !draft?.note.trim()) return
    dispatch({
      type: "add-marker",
      reviewId: review.id,
      marker: { ...draft, width },
    })
    toggleDrawing(false)
  }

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
    clearDraft,
    finishDrag,
    setNote,
    setColor,
    setShape,
    save,
    bySide: {
      a: markersFor(review, "a", width),
      b: markersFor(review, "b", width),
    },
  }
}
