import { useRef, useState } from "react"
import type { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import type { Side } from "@easter-review-desk/domain-schemas/media"
import { useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import type { MarkerRect } from "@/components/review/marks/picture-mark-overlay"
import { reportMarkError } from "@easter-review-desk/review-state/components/review/marks/mark-error"
import { toast } from "@/components/ui/toast"
import {
  draftAfterDrag,
  markersFor,
  viewShowsMarks,
  type ImageReview,
  type ImageView,
} from "@easter-review-desk/review-state/lib/image-view"
import { markControls } from "@easter-review-desk/review-state/lib/mark-view"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import type { MarkColor, MarkShape } from "@easter-review-desk/domain-schemas/mark"
import { saveImageMark } from "./image-mark-request"
import { useRefreshedMarkers } from "./use-refreshed-markers"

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
  const { markers, startSave, acknowledge, remove } = useRefreshedMarkers(review.markers)
  // Version counter binds an async save to its exact draft so a late response never clears a newer draft.
  const draftVersionRef = useRef(0)
  const pendingVersionRef = useRef<number | null>(null)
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
      const startedAt = startSave()
      const saved = await saveImageMark(review.id, request)
      acknowledge(saved, startedAt)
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
      reportMarkError(toast, "imageMarkFailed", error)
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
    remove,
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
