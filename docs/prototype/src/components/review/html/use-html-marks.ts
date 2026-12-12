import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { offeredWidth, sameWidth } from "@/lib/html-marks"
import type { HtmlBundle, Marker, Review } from "@/lib/types"
import type { HtmlFrameHandle, HtmlFrameProps } from "./html-frame"
import { type MarkLocation, useHtmlMarkDraft } from "./use-html-mark-draft"

export type HtmlMarkPane = {
  id: string
  label: string
  bundle: HtmlBundle
  marks: Marker[]
  location: MarkLocation
}

type Width = HtmlFrameProps["width"]
type PaneStatus = Parameters<NonNullable<HtmlFrameProps["onStatus"]>>[0]
type Statuses = Partial<Record<string, PaneStatus>>

function useMarkSelection() {
  const [width, setWidth] = useState<Width>("fit")
  const [selectedId, setSelectedId] = useState<string>()
  const [statuses, setStatuses] = useState<Statuses>({})
  const frames = useRef(new Map<string, HtmlFrameHandle>())
  const pending = useRef<{ paneId: string; markId: string; width: number }>(
    null
  )
  useLayoutEffect(() => {
    const request = pending.current
    if (!request || width !== request.width) return
    // The target may only exist after the embedded page has laid out at the new width.
    const status = statuses[request.paneId]
    if (!status || !sameWidth(status.width, request.width)) return
    pending.current = null
    frames.current.get(request.paneId)?.reveal(request.markId)
  }, [width, statuses, selectedId])

  function changeWidth(value: Width) {
    pending.current = null
    setWidth(value)
  }

  function select(paneId: string, markId: string, offered?: number) {
    setSelectedId(markId)
    if (offered !== undefined && offered !== width) {
      pending.current = { paneId, markId, width: offered }
      setWidth(offered)
      return
    }
    if (pending.current?.width === width && offered === width) {
      pending.current = { paneId, markId, width: offered }
      return
    }
    pending.current = null
    frames.current.get(paneId)?.reveal(markId)
  }

  function reportStatus(paneId: string, status: PaneStatus) {
    setStatuses((current) => ({ ...current, [paneId]: status }))
  }
  const attachFrame = useCallback(
    (paneId: string, frame: HtmlFrameHandle | null) => {
      if (frame) frames.current.set(paneId, frame)
      else frames.current.delete(paneId)
    },
    []
  )

  return {
    width,
    selectedId,
    statuses,
    attachFrame,
    getFrame: (paneId: string) => frames.current.get(paneId),
    changeWidth,
    select,
    reportStatus,
  }
}

function frameBindings(
  pane: HtmlMarkPane,
  selection: ReturnType<typeof useMarkSelection>,
  draft: ReturnType<typeof useHtmlMarkDraft>,
  visible: boolean
): Omit<HtmlFrameProps, "ref"> {
  const { width, selectedId, reportStatus } = selection
  return {
    bundle: pane.bundle,
    title: pane.label,
    width,
    marks: pane.marks,
    selectedId,
    draft:
      draft.draft?.paneId === pane.id && !draft.pending
        ? draft.draft.target
        : null,
    marksVisible: visible,
    marksHeld: draft.pending && draft.draft?.paneId === pane.id,
    picking: draft.picking,
    onDraft: ({ anchor, width, view, x, y, w, h }) =>
      draft.start({
        paneId: pane.id,
        label: pane.label,
        location: pane.location,
        anchor,
        width,
        view,
        target: { selector: anchor.selector, x, y, w, h },
      }),
    onDraftCancel: draft.cancel,
    onStatus: (status) => reportStatus(pane.id, status),
  }
}

function widthForMark(marker: Marker, widths: number[]) {
  if (marker.width !== undefined) return offeredWidth(marker.width, widths)
}

export function useHtmlMarks(
  review: Pick<Review, "id" | "status">,
  panes: HtmlMarkPane[]
) {
  const [visible, setVisible] = useState(true)
  const widths = [
    ...new Set(panes.flatMap(({ bundle }) => bundle.widths)),
  ].sort((a, b) => a - b)
  const selection = useMarkSelection()
  const draft = useHtmlMarkDraft(review, selection.getFrame)
  const { getFrame, width, selectedId, statuses, attachFrame } = selection
  const widthDisabled = draft.pending || draft.draft !== null

  function changeWidth(value: Width) {
    if (widthDisabled || value === width) return
    selection.changeWidth(value)
  }

  function selectionDisabled(offered: number | undefined) {
    return (
      draft.pending ||
      (widthDisabled && offered !== undefined && offered !== width)
    )
  }

  function select(paneId: string, marker: Marker) {
    const offered = widthForMark(marker, widths)
    if (selectionDisabled(offered)) return
    selection.select(paneId, marker.id, offered)
  }

  function save() {
    const pane = panes.find(({ id }) => id === draft.draft?.paneId)
    if (!pane) return
    draft.save(pane.bundle.widths)
  }

  return {
    width,
    selectedId,
    statuses,
    attachFrame,
    changeWidth,
    widthDisabled,
    selectionDisabled: (marker: Marker) =>
      selectionDisabled(widthForMark(marker, widths)),
    select,
    widths,
    visible,
    setVisible,
    draft,
    changeDrawing: (pressed: boolean) =>
      draft.changeDrawing(pressed, panes[0] && getFrame(panes[0].id)),
    frameProps: (pane: HtmlMarkPane) =>
      frameBindings(pane, selection, draft, visible),
    save,
  }
}
