import { useEffect, useRef, useState } from "react"
import type { MarkColor, MarkPicture } from "@easter-review-desk-mcp/contract/domain/mark"
import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { toast } from "@/components/ui/toast"
import { captureReplyFrom, postCaptureRequest } from "@/lib/capture-bridge"
import { requestTabCapture } from "@/lib/capture-requests"
import { defaultMarkColor } from "@/lib/mark-colors"
import { cropMark, measureCapture } from "@/lib/mark-capture"
import type { HtmlDraft } from "./use-html-marks"

export type HtmlMarkInput = Pick<SaveMarkRequest, "htmlPage" | "x" | "y" | "w" | "h" | "width" | "anchor" | "picture"> & {
  note: string
  color: MarkColor
  shape: "rect"
}

export function useHtmlMarkDraft() {
  const ready = useRef(false)
  const active = useRef<HtmlDraft>(undefined)
  const saving = useRef(false)
  const [picture, setPicture] = useState<MarkPicture>()
  const [pending, setPending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [note, setNote] = useState("")
  const [color, setColor] = useState<MarkColor>(defaultMarkColor)

  useEffect(() => {
    const id = crypto.randomUUID()
    function receive(event: MessageEvent<unknown>) {
      const reply = captureReplyFrom(event)
      if (reply?.id === id && reply.reviewDesk === "ready") {
        ready.current = true
        window.removeEventListener("message", receive)
      }
    }
    window.addEventListener("message", receive)
    postCaptureRequest({ reviewDesk: "hello", id })
    return () => {
      active.current = undefined
      ready.current = false
      window.removeEventListener("message", receive)
    }
  }, [])

  function clear() {
    active.current = undefined
    setPending(false)
    setPicture(undefined)
    setNote("")
    setColor(defaultMarkColor)
  }

  function capture(next: HtmlDraft, frame: HTMLIFrameElement, failed: () => void) {
    if (!ready.current) return false
    active.current = next
    setColor(defaultMarkColor)
    const measurement = measureCapture(frame)
    setPending(true)
    setPicture(undefined)
    void requestTabCapture()
      .then((src) => cropMark(src, measurement, next.mark.view))
      .then((result) => {
        if (active.current !== next) return
        setPicture(result)
        setPending(false)
      })
      .catch((error: unknown) => {
        if (active.current !== next) return
        setPending(false)
        failed()
        toast.add({
          title: "Nem sikerült képet készíteni",
          description: error instanceof Error ? error.message : String(error),
          type: "error",
        })
      })
    return true
  }

  async function save(draft: HtmlDraft, write: (input: HtmlMarkInput) => Promise<boolean>, done: () => void) {
    if (!picture || !note.trim() || saving.current) return
    const { anchor, width, x, y, w, h } = draft.mark
    saving.current = true
    setSubmitting(true)
    try {
      if (await write({ anchor, width, x, y, w, h, picture, htmlPage: draft.htmlPage,
        note: note.trim(), color, shape: "rect" }) && active.current === draft) done()
    } finally {
      saving.current = false
      setSubmitting(false)
    }
  }

  return { picture, pending, submitting, note, setNote, color, setColor, capture, clear, save }
}
