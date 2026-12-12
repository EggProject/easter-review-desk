import { useReportDraft } from "@/components/review/leave-guard"
import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { offeredWidth } from "@/lib/html-marks"
import type { HtmlPane, Review } from "@/lib/types"
import type { HtmlFrameHandle, HtmlFrameProps, Target } from "./html-frame"

export type MarkLocation = { sideId: HtmlPane["id"] } | { optionId: string }
type FrameDraft = Parameters<NonNullable<HtmlFrameProps["onDraft"]>>[0]
type Draft = {
  paneId: string
  label: string
  location: MarkLocation
  width: number
  anchor: FrameDraft["anchor"]
  target: Target
}

function useMarkToggleFocus(drawing: boolean, saving: boolean) {
  const toggleRef = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const attachToggle = useCallback((button: HTMLButtonElement | null) => {
    toggleRef.current = button
  }, [])
  useLayoutEffect(() => {
    if (!drawing && !saving && restoreFocus.current) {
      restoreFocus.current = false
      toggleRef.current?.focus()
    }
  }, [drawing, saving])
  function requestRestore(restore: boolean) {
    restoreFocus.current = restore
  }

  return { attachToggle, requestRestore }
}

function useSaveMarker(reviewId: string) {
  const { dispatch, getState } = useDesk()
  return async (
    draft: Draft,
    note: string,
    frame: HtmlFrameHandle,
    widths: number[]
  ) => {
    const { anchor, location, target, width } = draft
    const { x, y, w, h } = target
    const picture = await frame.capture(target)
    const review = getState().reviews.find((item) => item.id === reviewId)
    if (review?.status !== "waiting-user") return
    dispatch({
      type: "add-marker",
      reviewId,
      marker: {
        ...location,
        anchor,
        width: offeredWidth(width, widths) ?? width,
        x,
        y,
        w,
        h,
        note: note.trim(),
        ...(picture === null ? {} : { picture }),
      },
    })
    if (picture === null) {
      toast.add({
        title: "A jelölés kép nélkül mentődött",
        description: "Az oldalról nem sikerült képet készíteni.",
        type: "warning",
      })
    }
  }
}

export function useHtmlMarkDraft(review: Pick<Review, "id" | "status">) {
  const [drawing, setDrawing] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)
  useReportDraft((saving && "saving") || (draft && "draft") || null)
  const { attachToggle, requestRestore } = useMarkToggleFocus(drawing, saving)
  const saveMarker = useSaveMarker(review.id)
  const canDraw = review.status === "waiting-user"
  const picking = canDraw && drawing && !saving
  function clearDraft() {
    setDraft(null)
    setNote("")
  }
  function stop(restore: boolean) {
    requestRestore(restore)
    setDrawing(false)
    clearDraft()
  }

  function changeDrawing(pressed: boolean, firstFrame?: HtmlFrameHandle) {
    if (!canDraw || saving) return
    if (pressed) {
      setDrawing(true)
      firstFrame?.focus()
    } else stop(false)
  }

  function start(next: Draft) {
    if (!picking) return
    setDraft(next)
  }

  async function save(frame: HtmlFrameHandle, widths: number[]) {
    if (!picking || !draft || !note.trim()) return
    setSaving(true)
    await saveMarker(draft, note, frame, widths)
    stop(true)
    setSaving(false)
  }

  return {
    draft,
    note,
    setNote,
    drawing: canDraw && drawing,
    picking,
    canDraw,
    saving,
    attachToggle,
    changeDrawing,
    clearDraft,
    start,
    save,
    cancel() {
      if (picking) stop(true)
    },
  }
}
