import { useEffect, useRef, useState } from "react"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { Side } from "@easter-review-desk-mcp/contract/domain/media"
import { useReportDraft } from "@/components/review/leave-guard"
import type { MarkerRect } from "@/components/review/marks/picture-mark-overlay"
import { toast } from "@/components/ui/toast"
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
  const [saving, setSaving] = useState(false)
  const [selectedId, select] = useState<string>()
  const [draft, setDraft] = useState<MarkerDraft | null>(null)
  const [markers, setMarkers] = useState<readonly Marker[]>(review.markers)
  // Version counter binds an async save to its exact draft so a late response never clears a newer draft.
  const draftVersionRef = useRef(0)
  const pendingVersionRef = useRef<number | null>(null)
  // Retain acknowledged saves until a refresh carries them so stale pre-save reads cannot drop them.
  const acknowledgedRef = useRef<Map<string, Marker>>(new Map())
  useEffect(() => {
    const incomingIds = new Set(review.markers.map((marker) => marker.id))
    for (const id of acknowledgedRef.current.keys()) {
      if (incomingIds.has(id)) acknowledgedRef.current.delete(id)
    }
    const retained = [...acknowledgedRef.current.values()]
    setMarkers(
      retained.length > 0 ? [...review.markers, ...retained] : review.markers
    )
  }, [review.markers])
  const { canDraw, canToggleVisible } = markControls({
    showable: viewShowsMarks(view),
    markable: review.status === "waiting-user",
    visible,
    drawing,
  })
  useReportDraft(canDraw && drawing && draft ? "draft" : null)

  function bumpDraft() {
    draftVersionRef.current += 1
    pendingVersionRef.current = null
    setSaving(false)
  }

  function clearDraft() {
    bumpDraft()
    setDraft(null)
  }

  function toggleDrawing(pressed: boolean) {
    setDrawing(pressed)
    clearDraft()
  }

  function forget(id: string) {
    acknowledgedRef.current.delete(id)
  }

  function finishDrag(sideId: Side["id"], rect: MarkerRect | null) {
    if (!rect) return
    bumpDraft()
    setDraft((current) => ({
      ...draftAfterDrag(current, rect),
      color: current?.color ?? defaultMarkColor,
      shape: current?.shape ?? "rect",
      sideId,
    }))
  }

  function setNote(note: string) {
    if (pendingVersionRef.current !== null) return
    setDraft((current) => current && { ...current, note })
  }

  function setColor(color: MarkColor) {
    if (pendingVersionRef.current !== null) return
    setDraft((current) => current && { ...current, color })
  }

  function setShape(shape: MarkShape) {
    if (pendingVersionRef.current !== null) return
    setDraft((current) => current && { ...current, shape })
  }

  async function save(): Promise<boolean> {
    if (!canDraw || !drawing || !draft?.note.trim()) return false
    const version = draftVersionRef.current
    if (pendingVersionRef.current === version) return false
    pendingVersionRef.current = version
    setSaving(true)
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
      acknowledgedRef.current.set(saved.id, saved)
      setMarkers((current) =>
        current.some((marker) => marker.id === saved.id)
          ? current
          : [...current, saved]
      )
      if (draftVersionRef.current !== version) return false
      pendingVersionRef.current = null
      setSaving(false)
      toggleDrawing(false)
      return true
    } catch (error) {
      if (draftVersionRef.current === version) {
        pendingVersionRef.current = null
        setSaving(false)
      }
      toast.add({
        title: "A jelölést nem sikerült menteni",
        description: error instanceof Error ? error.message : String(error),
        type: "error",
      })
      return false
    }
  }

  const markedReview: ImageReview = { ...review, markers }
  return {
    visible,
    setVisible,
    drawing,
    saving,
    toggleDrawing,
    forget,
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
