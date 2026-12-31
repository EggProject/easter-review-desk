import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { MarkColor, MarkPicture } from "@easter-review-desk/domain-schemas/mark"
import type { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { toast } from "@/components/ui/toast"
import { pageCapture, type CaptureBridgeState } from "@easter-review-desk/page-capture/page-capture"
import { captureErrorText } from "@/lib/capture-errors/feedback"
import { toastTitle } from "@easter-review-desk/review-state/lib/feedback"
import { config } from "@/config"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { cropMark, measureCapture } from "@easter-review-desk/page-capture/mark-capture"
import type { HtmlDraft } from "@easter-review-desk/review-state/html-draft"

const bridgeCapture = pageCapture(config.capture)

export type HtmlMarkInput = Pick<SaveMarkRequest, "htmlPage" | "x" | "y" | "w" | "h" | "width" | "anchor" | "picture"> & {
  note: string
  color: MarkColor
  shape: "rect"
}

export function useHtmlMarkDraft() {
  const [bridge, setBridge] = useState<CaptureBridgeState>("checking")
  const active = useRef<HtmlDraft>(undefined)
  const saving = useRef(false)
  const [picture, setPicture] = useState<MarkPicture>()
  const [pending, setPending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [note, setNote] = useState("")
  const [color, setColor] = useState<MarkColor>(defaultMarkColor)

  useEffect(() => {
    const stop = bridgeCapture.observe(setBridge)
    return () => {
      active.current = undefined
      stop()
    }
  }, [])

  function clear() {
    active.current = undefined
    setPending(false)
    setPicture(undefined)
    setNote("")
    setColor(defaultMarkColor)
  }

  function capture(next: HtmlDraft, frame: HTMLIFrameElement, commit: () => void, failed: () => void) {
    if (bridge !== "ready") return false
    active.current = next
    flushSync(() => {
      commit()
      setColor(defaultMarkColor)
      setPending(true)
      setPicture(undefined)
    })
    const measurement = measureCapture(frame)
    void bridgeCapture.request()
      .then(async (src) => {
        if (active.current !== next) return
        const result = await cropMark(src, measurement, next.mark.view)
        if (active.current !== next) return
        setPicture(result)
        setPending(false)
      })
      .catch((error: unknown) => {
        if (active.current !== next) return
        clear()
        failed()
        toast.add({
          title: toastTitle("captureFailed"),
          description: captureErrorText(error),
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

  return { bridge, picture, pending, submitting, note, setNote, color, setColor, capture, clear, save }
}
