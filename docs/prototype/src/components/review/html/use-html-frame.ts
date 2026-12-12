import { useCallback, useEffect, useImperativeHandle, useRef } from "react"
import type { Ref, RefObject } from "react"
import {
  deskMarks,
  frameMessagesToPost,
  parseFrameMessage,
  type DeskMessage,
  type LastPostedFrameState,
} from "@/lib/html-marks"
import type { HtmlFrameHandle, HtmlFrameProps } from "./html-frame"

type FrameRef = RefObject<HTMLIFrameElement | null>

function useAnswers(
  iframe: FrameRef,
  sync: (force?: boolean) => void,
  props: HtmlFrameProps,
  token: string
) {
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
    }
    window.addEventListener("message", receive)
    return () => window.removeEventListener("message", receive)
  }, [iframe, token])
}
function useHandle(
  ref: Ref<HtmlFrameHandle> | undefined,
  iframe: FrameRef,
  sync: (force?: boolean) => void,
  post: (message: DeskMessage) => void
) {
  useImperativeHandle(
    ref,
    () => ({
      focus: () => iframe.current?.focus(),
      reveal: (id) => post({ desk: "reveal", id }),
      element: () => iframe.current,
      sync: () => sync(true),
    }),
    [iframe, post, sync]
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
    marksHeld = false,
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
      const messages = frameMessagesToPost(
        last,
        serialized,
        picking,
        force,
        marksHeld
      )
      if (messages.marks && post(message)) last.marks = serialized
      if (messages.mode && post({ desk: "mode", picking }))
        last.picking = picking
    },
    [post, marks, selectedId, draft, marksVisible, picking, marksHeld]
  )
  useAnswers(iframe, sync, props, token)
  useEffect(() => {
    sync()
  }, [sync])
  useHandle(ref, iframe, sync, post)
  return { iframe, sync: () => sync() }
}
