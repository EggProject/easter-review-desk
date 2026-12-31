import { config } from "@easter-review-desk/review-state/config"
import { useCallback, useLayoutEffect, useRef, useState } from "react"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { HtmlPane } from "@easter-review-desk/domain-schemas/media"
import { sameWidth } from "@easter-review-desk/review-state/lib/html-marks"
import type { HtmlFrameHandle, HtmlFrameProps } from "./html-frame"
import type { FrameDraft, HtmlDraft } from "@easter-review-desk/review-state/html-draft"
import type { HtmlFrameStatus } from "./use-html-frame"
import { useHtmlMarkDraft } from "./use-html-mark-draft"

type Side = HtmlPane["id"]
type Width = HtmlFrameProps["width"]

export function mergedWidths(widths: readonly number[]): number[] {
  return [...new Set(widths)]
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b)
}

export function useHtmlMarks(widths: readonly number[], onDraftChange?: (draft: HtmlDraft | undefined) => void) {
  const [width, setWidth] = useState<Width>(() =>
    config.htmlWidth !== "fit" && widths.includes(config.htmlWidth) ? config.htmlWidth : "fit"
  )
  const [selectedId, setSelectedId] = useState<string>()
  const [statuses, setStatuses] = useState<Partial<Record<Side, HtmlFrameStatus>>>({})
  const [draft, setDraft] = useState<HtmlDraft>()
  const [visible, setVisible] = useState(true)
  const capture = useHtmlMarkDraft()
  const draftRef = useRef<HtmlDraft>(undefined)
  const [picking, setPicking] = useState(false)
  const frames = useRef(new Map<Side, HtmlFrameHandle>())
  const pending = useRef<{ sideId: Side; id: string; width: number }>(undefined)
  const attachFrame = useCallback((sideId: Side, handle: HtmlFrameHandle | null) => {
    if (handle) frames.current.set(sideId, handle)
    else frames.current.delete(sideId)
  }, [])

  useLayoutEffect(() => {
    const request = pending.current
    if (!request || width !== request.width) return
    const viewport = statuses[request.sideId]?.viewport
    if (!viewport || !sameWidth(viewport.width, request.width)) return
    pending.current = undefined
    frames.current.get(request.sideId)?.reveal(request.id)
  }, [width, statuses, selectedId])

  function applyDraft(next: HtmlDraft | undefined) {
    if (next === draftRef.current) return
    draftRef.current = next
    setDraft(next)
    onDraftChange?.(next)
  }

  function changeWidth(value: Width) {
    pending.current = undefined
    setWidth(value)
  }

  function offeredWidth({ width: measured }: Marker) {
    return measured === undefined ? undefined : widths.find((item) => sameWidth(item, measured))
  }

  function selectionDisabled(marker: Marker) {
    const target = offeredWidth(marker)
    return capture.pending || (draft !== undefined && target !== undefined && target !== width)
  }

  function select(sideId: Side, marker: Marker) {
    const target = offeredWidth(marker)
    setSelectedId(marker.id)
    if (target !== undefined && width !== target) {
      pending.current = { sideId, id: marker.id, width: target }
      setWidth(target)
      return
    }
    if (pending.current?.width === width && target === width) {
      pending.current = { sideId, id: marker.id, width: target }
      return
    }
    pending.current = undefined
    frames.current.get(sideId)?.reveal(marker.id)
  }

  function reportStatus(sideId: Side, status: HtmlFrameStatus | undefined) {
    setStatuses((current) => ({ ...current, [sideId]: status }))
  }

  function reportDraft(sideId: Side, htmlPage: string, mark: FrameDraft | undefined) {
    const previous = draftRef.current
    if (mark && (capture.pending || capture.submitting)) return previous?.sideId === sideId && capture.pending
    const next = mark ? { sideId, htmlPage, mark }
      : previous?.sideId === sideId && previous.htmlPage === htmlPage ? undefined : previous
    const frame = frames.current.get(sideId)?.element()
    if (mark && next && frame && capture.capture(next, frame, () => { applyDraft(next) }, () => { applyDraft(undefined) })) return true
    applyDraft(next)
    if (!next && previous) capture.clear()
    return false
  }

  function changeDrawing(pressed: boolean, sideId?: Side) {
    if (pressed && (!visible || capture.bridge !== "ready")) return
    setPicking(pressed)
    if (!pressed) {
      applyDraft(undefined)
      capture.clear()
    }
    else if (sideId !== undefined) frames.current.get(sideId)?.focus()
  }

  return {
    width, widths, selectedId, statuses, draft, visible, setVisible, picking, attachFrame, changeWidth,
    select, selectionDisabled, reportStatus, reportDraft, changeDrawing, capture,
  }
}
