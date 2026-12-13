import { useReportDraft } from "@/components/review/leave-guard"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"
import { toast } from "@/components/ui/toast"
import { captureErrorText } from "@/lib/capture-bridge"
import { useDesk } from "@/lib/desk-context"
import { markCapture, type CaptureState } from "@/lib/mark-capture"
import { draftPicture, offeredWidth } from "@/lib/html-marks"
import { defaultMarkColor } from "@/lib/mark-colors"
import type { MarkColor, HtmlPane, MarkPicture, Review } from "@/lib/types"
import type { HtmlFrameHandle, HtmlFrameProps, Target } from "./html-frame"
import { useCapture } from "./capture-provider"

export type MarkLocation = { sideId: HtmlPane["id"] } | { optionId: string }
type FrameDraft = Parameters<NonNullable<HtmlFrameProps["onDraft"]>>[0]
type Draft = {
  paneId: string
  label: string
  location: MarkLocation
  width: number
  anchor: FrameDraft["anchor"]
  target: Target
  view: FrameDraft["view"]
  picture?: MarkPicture
}

async function startCapture(
  next: Draft,
  picking: boolean,
  getFrame: (paneId: string) => HtmlFrameHandle | undefined,
  capture: ReturnType<typeof useCapture>["capture"],
  apply: (
    event: Parameters<typeof markCapture<Draft>>[1]
  ) => ReturnType<typeof markCapture<Draft>>["effects"]
) {
  const element = getFrame(next.paneId)?.element()
  const request = {}
  const effects = apply({
    type: "draft",
    draft: next,
    paneId: next.paneId,
    picking,
    hasElement: !!element,
    request,
  })
  if (!effects.some((effect) => effect.type === "capture") || !element) return
  const result = await capture(element)
  if (!result.ok) {
    apply({ type: "answer", request, result })
    return
  }
  apply({
    type: "answer",
    request,
    result: {
      ok: true,
      draft: {
        ...next,
        picture: draftPicture(next.view, result),
      },
    },
  })
}

function useCaptureDraft(
  picking: boolean,
  getFrame: (paneId: string) => HtmlFrameHandle | undefined
) {
  const initial: CaptureState<Draft> = { draft: null, active: null, queued: [] }
  const [draft, setDraft] = useState<Draft | null>(null)
  const [note, setNote] = useState("")
  const [color, setColor] = useState<MarkColor>(defaultMarkColor)
  const state = useRef(initial)
  const lookup = useRef(getFrame)
  const bridge = useCapture()
  useEffect(() => {
    lookup.current = getFrame
  }, [getFrame])
  useEffect(
    () => () => {
      state.current = markCapture(state.current, { type: "unmount" }).state
    },
    []
  )
  function apply(event: Parameters<typeof markCapture<Draft>>[1]) {
    const stateBefore = state.current
    const result = markCapture(stateBefore, event)
    state.current = result.state
    for (const effect of result.effects) {
      if (effect.type === "sync") lookup.current(effect.paneId)?.sync()
      if (effect.type === "clear-note") {
        setNote("")
        setColor(defaultMarkColor)
      }
      if (effect.type === "toast") {
        toast.add({
          title: "Nem sikerült képet készíteni",
          description: captureErrorText(effect.error),
          type: "warning",
        })
      }
    }
    if (event.type !== "unmount" && result.state !== stateBefore) {
      if (event.type === "draft") {
        setColor(defaultMarkColor)
        flushSync(() => setDraft(result.state.draft))
      } else {
        setDraft(result.state.draft)
      }
    }
    return result.effects
  }
  function clearDraft() {
    apply({ type: "drop" })
  }
  function start(next: Draft) {
    return startCapture(next, picking, lookup.current, bridge.capture, apply)
  }
  return { draft, note, setNote, color, setColor, clearDraft, start }
}

function useSaveMarker(
  review: Pick<Review, "id" | "status">,
  draft: Draft | null,
  note: string,
  color: MarkColor,
  stop: (focus: boolean) => void
) {
  const { dispatch, getState } = useDesk()
  function save(widths: number[]) {
    if (!draft?.picture || !note.trim()) return
    const current = getState().reviews.find((item) => item.id === review.id)
    if (current?.status !== "waiting-user") return
    const { anchor, location, target, width, picture } = draft
    const { x, y, w, h } = target
    dispatch({
      type: "add-marker",
      reviewId: review.id,
      marker: {
        ...location,
        anchor,
        width: offeredWidth(width, widths) ?? width,
        x,
        y,
        w,
        h,
        note: note.trim(),
        color,
        picture,
      },
    })
    stop(true)
  }
  return save
}

export function useHtmlMarkDraft(
  review: Pick<Review, "id" | "status">,
  getFrame: (paneId: string) => HtmlFrameHandle | undefined
) {
  const [drawing, setDrawing] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  const bridge = useCapture()
  const canDraw = review.status === "waiting-user" && bridge.state === "ready"
  const capture = useCaptureDraft(canDraw && drawing, getFrame)
  const { draft, note, setNote, color, setColor, clearDraft, start } = capture
  const pending = !!draft && !draft.picture
  const picking = canDraw && drawing && !pending
  useReportDraft(draft ? "draft" : null)
  useLayoutEffect(() => {
    if (!drawing && restore.current) {
      restore.current = false
      toggle.current?.focus()
    }
  }, [drawing])
  const attachToggle = useCallback((button: HTMLButtonElement | null) => {
    toggle.current = button
  }, [])
  function stop(focus: boolean) {
    restore.current = focus
    setDrawing(false)
    clearDraft()
  }
  function changeDrawing(pressed: boolean, frame?: HtmlFrameHandle) {
    if (!canDraw || pending) return
    if (pressed) {
      setDrawing(true)
      frame?.focus()
    } else stop(false)
  }
  const save = useSaveMarker(review, draft, note, color, stop)
  return {
    draft,
    note,
    setNote,
    color,
    setColor,
    drawing: canDraw && drawing,
    picking,
    canDraw,
    pending,
    attachToggle,
    changeDrawing,
    clearDraft,
    start,
    save,
    cancel() {
      stop(true)
    },
  }
}
