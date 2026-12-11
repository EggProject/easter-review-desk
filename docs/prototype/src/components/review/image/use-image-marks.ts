import { useState } from "react"
import { useDesk } from "@/lib/desk-context"
import { markersFor } from "@/lib/image-view"
import type { ImageReview, Marker, Side } from "@/lib/types"
import type { ImageView } from "./image-toolbar"

export type MarkerRect = Pick<Marker, "x" | "y" | "w" | "h">
export type MarkerDraft = MarkerRect & { sideId: Side["id"]; note: string }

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
  const canDraw = view === "side" && review.status === "waiting-user"

  function clearDraft() {
    setDraft(null)
  }

  function toggleDrawing(pressed: boolean) {
    setDrawing(pressed)
    clearDraft()
  }

  function finishDrag(sideId: Side["id"], rect: MarkerRect | null) {
    setDraft(rect && { ...rect, sideId, note: "" })
  }

  function setNote(note: string) {
    setDraft((current) => current && { ...current, note })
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
    selectedId,
    select,
    draft,
    clearDraft,
    finishDrag,
    setNote,
    save,
    bySide: {
      a: markersFor(review, "a", width),
      b: markersFor(review, "b", width),
    },
  }
}
