import { useCallback, useEffect, useImperativeHandle, useRef } from "react"
import type { Ref, RefObject } from "react"
import {
  deskMarks,
  frameMessagesToPost,
  parseFrameMessage,
  updatePictureRequest,
  type DeskMessage,
  type LastPostedFrameState,
  type PictureRequestEvent,
} from "@/lib/html-marks"
import type { HtmlFrameHandle, HtmlFrameProps, Target } from "./html-frame"
import type { MarkPicture } from "@/lib/types"

type Pending = {
  request: number
  timer: ReturnType<typeof setTimeout>
  resolve(value: MarkPicture | null): void
}
type PendingRef = RefObject<Pending | null>
type FrameRef = RefObject<HTMLIFrameElement | null>

function applyPictureRequest(
  ref: PendingRef,
  event: PictureRequestEvent<Pending>
) {
  const next = updatePictureRequest(ref.current, event)
  ref.current = next.pending
  if (next.resolution) {
    const { pending, value } = next.resolution
    clearTimeout(pending.timer)
    pending.resolve(value)
  }
}

function useAnswers(
  iframe: FrameRef,
  sync: (force?: boolean) => void,
  props: HtmlFrameProps,
  token: string
) {
  const pending = useRef<Pending | null>(null)
  const { onDraft, onDraftCancel, onStatus } = props
  const latest = useRef({ onDraft, onDraftCancel, onStatus, sync })
  useEffect(() => {
    latest.current = { onDraft, onDraftCancel, onStatus, sync }
  }, [onDraft, onDraftCancel, onStatus, sync])
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== iframe.current?.contentWindow) return
      const message = parseFrameMessage(event.data, token)
      if (!message) return
      const { onDraft, onDraftCancel, onStatus, sync } = latest.current
      if (message.desk === "ready") sync(true)
      else if (message.desk === "status")
        onStatus?.({ width: message.width, found: message.found })
      else if (message.desk === "draft") onDraft?.(message)
      else if (message.desk === "draft-cancel") onDraftCancel?.()
      else if (message.desk === "picture" || message.desk === "picture-failed")
        applyPictureRequest(pending, message)
    }
    window.addEventListener("message", receive)
    return () => window.removeEventListener("message", receive)
  }, [iframe, token])
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current.timer)
        pending.current.resolve(null)
        pending.current = null
      }
    },
    [pending]
  )
  return pending
}
function useHandle(
  ref: Ref<HtmlFrameHandle> | undefined,
  iframe: FrameRef,
  pending: PendingRef,
  post: (message: DeskMessage) => void
) {
  const counter = useRef(0)
  useImperativeHandle(
    ref,
    () => ({
      focus: () => iframe.current?.focus(),
      reveal: (id) => post({ desk: "reveal", id }),
      capture: (target: Target) =>
        new Promise((resolve) => {
          const request = ++counter.current
          const timer = setTimeout(() => {
            applyPictureRequest(pending, { desk: "timeout", request })
          }, 3000)
          applyPictureRequest(pending, {
            desk: "start",
            pending: { request, timer, resolve },
          })
          post({ desk: "capture", request, ...target })
        }),
    }),
    [iframe, pending, post]
  )
}
const emptyMarks: NonNullable<HtmlFrameProps["marks"]> = []
export function useHtmlFrame(props: HtmlFrameProps, token: string) {
  const {
    ref,
    marks = emptyMarks,
    selectedId,
    draft = null,
    marksVisible = true,
    picking = false,
  } = props
  const iframe = useRef<HTMLIFrameElement>(null)
  const lastPosted = useRef<LastPostedFrameState>({})
  const post = useCallback((message: DeskMessage) => {
    const page = iframe.current?.contentWindow
    if (!page) return false
    page.postMessage(message, "*")
    return true
  }, [])
  const sync = useCallback(
    (force = false) => {
      const message: DeskMessage = {
        desk: "marks",
        marks: deskMarks(marks, selectedId),
        draft,
        visible: marksVisible,
      }
      const serialized = JSON.stringify(message)
      const last = lastPosted.current
      const messages = frameMessagesToPost(last, serialized, picking, force)
      if (messages.marks && post(message)) last.marks = serialized
      if (messages.mode && post({ desk: "mode", picking }))
        last.picking = picking
    },
    [post, marks, selectedId, draft, marksVisible, picking]
  )
  const pending = useAnswers(iframe, sync, props, token)
  useEffect(() => {
    sync()
  }, [sync])
  useHandle(ref, iframe, pending, post)
  return { iframe, sync: () => sync() }
}
