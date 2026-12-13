import { useReportDraft } from "@/components/review/leave-guard"
import { useCallback, useState, type RefObject } from "react"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import type {
  MarkerRect,
  MarkPen,
} from "@/components/review/marks/picture-mark-overlay"
import { useDesk } from "@/lib/desk-context"
import { formatTime } from "@/lib/video-view"

export type VideoDraft = { time: number; rect: MarkerRect | null; pen: MarkPen }

const noFrame: MarkerRect = { x: 0, y: 0, w: 0, h: 0 }

export function VideoMarkerEditor({
  reviewId,
  draft,
  noteRef,
  onPen,
  onClose,
}: {
  reviewId: string
  draft: VideoDraft
  /** The viewer gives the focus back to the note after a drag on the picture. */
  noteRef: RefObject<HTMLTextAreaElement | null>
  onPen(pen: MarkPen): void
  onClose(): void
}) {
  const { dispatch } = useDesk()
  useReportDraft("draft")
  const [note, setNote] = useState("")
  const focusNote = useCallback(
    (node: HTMLTextAreaElement | null) => {
      noteRef.current = node
      node?.focus()
    },
    [noteRef]
  )
  const { time, rect, pen } = draft

  return (
    <PictureMarkForm
      label="Mit látsz ennél a pillanatnál?"
      hint={`Jelölés ideje: ${formatTime(time)}. A megállított képre keretet is húzhatsz.`}
      noteRef={focusNote}
      note={note}
      setNote={setNote}
      color={pen.color}
      setColor={(color) => onPen({ ...pen, color })}
      shape={pen.shape}
      setShape={(shape) => onPen({ ...pen, shape })}
      onSave={() => {
        dispatch({
          type: "add-marker",
          reviewId,
          // A mark of a moment has no frame, and then no colour and no shape either.
          marker: rect
            ? { ...rect, ...pen, note, time }
            : { ...noFrame, note, time },
        })
        onClose()
      }}
      onCancel={onClose}
    />
  )
}
