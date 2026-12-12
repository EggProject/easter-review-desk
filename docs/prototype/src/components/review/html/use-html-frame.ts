import { useCallback, useEffect, useImperativeHandle, useRef } from "react"
import type { Ref, RefObject } from "react"
import { deskMarks, parseFrameMessage } from "@/lib/html-marks"
import type { DeskMessage } from "@/lib/html-marks"
import type { HtmlFrameHandle, HtmlFrameProps, Target } from "./html-frame"
import type { MarkPicture } from "@/lib/types"

type Pending = {
  request: number
  timer: ReturnType<typeof setTimeout>
  resolve(value: MarkPicture | null): void
}
type PendingRef = RefObject<Pending | null>
type FrameRef = RefObject<HTMLIFrameElement | null>
function useAnswers(
  iframe: FrameRef,
  pending: PendingRef,
  sync: () => void,
  props: HtmlFrameProps,
  token: string
) {
  const { onDraft, onDraftCancel, onStatus } = props
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== iframe.current?.contentWindow) return
      const message = parseFrameMessage(event.data, token)
      if (!message) return
      if (message.desk === "ready") sync()
      else if (message.desk === "status")
        onStatus?.({ width: message.width, found: message.found })
      else if (message.desk === "draft") onDraft?.(message)
      else if (message.desk === "draft-cancel") onDraftCancel?.()
      else if (
        message.desk === "picture" ||
        message.desk === "picture-failed"
      ) {
        if (pending.current?.request !== message.request) return
        const current = pending.current
        pending.current = null
        clearTimeout(current.timer)
        if (message.desk === "picture") {
          const { src, width, height, x, y, w, h } = message
          current.resolve({ src, width, height, x, y, w, h })
        } else current.resolve(null)
      }
    }
    window.addEventListener("message", receive)
    return () => window.removeEventListener("message", receive)
  }, [iframe, pending, sync, onDraft, onDraftCancel, onStatus, token])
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
          if (pending.current) {
            clearTimeout(pending.current.timer)
            pending.current.resolve(null)
          }
          const request = ++counter.current
          const timer = setTimeout(() => {
            if (pending.current?.request === request) {
              pending.current = null
              resolve(null)
            }
          }, 3000)
          pending.current = { request, timer, resolve }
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
  const pending = useRef<Pending | null>(null)
  const post = useCallback((message: DeskMessage) => {
    iframe.current?.contentWindow?.postMessage(message, "*")
  }, [])
  const sync = useCallback(() => {
    post({
      desk: "marks",
      marks: deskMarks(marks, selectedId),
      draft,
      visible: marksVisible,
    })
    post({ desk: "mode", picking })
  }, [post, marks, selectedId, draft, marksVisible, picking])
  useEffect(() => {
    sync()
  }, [sync])
  useAnswers(iframe, pending, sync, props, token)
  useHandle(ref, iframe, pending, post)
  return { iframe, sync }
}
