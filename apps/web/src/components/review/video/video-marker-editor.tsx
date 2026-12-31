import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useCallback, useState, type RefObject } from "react"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import type {
  MarkerRect,
  MarkPen,
} from "@/components/review/marks/picture-mark-overlay"
import { toast } from "@/components/ui/toast"
import { errorText, toastTitle } from "@easter-review-desk/review-state/lib/feedback"
import { formatTime } from "@easter-review-desk/review-state/lib/video-view"

export type VideoDraft = { time: number; rect: MarkerRect | null; pen: MarkPen }

export type NewVideoMarker = Omit<Marker, "id" | "n" | "author"> & {
  time: number
}

const noFrame: MarkerRect = { x: 0, y: 0, w: 0, h: 0 }

export function VideoMarkerEditor({
  draft,
  noteRef,
  saving,
  onPen,
  onSave,
  onClose,
}: {
  draft: VideoDraft
  /** The viewer gives the focus back to the note after a drag on the picture. */
  noteRef: RefObject<HTMLTextAreaElement | null>
  /** While the save is on its way the note, the pen and the shape stay as they were sent. */
  saving: boolean
  onPen: (pen: MarkPen) => void
  /** Resolves when the mark is stored. The viewer closes the draft, and only the draft this save was submitted for. */
  onSave: (marker: NewVideoMarker) => Promise<void>
  onClose: () => void
}) {
  const { t } = useTranslation("web")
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

  function submit() {
    if (saving || !note.trim()) return
    // A mark of a moment has no frame, and then no colour and no shape either.
    const marker: NewVideoMarker = rect
      ? { ...rect, ...pen, note, time }
      : { ...noFrame, note, time }
    void onSave(marker).catch((error: unknown) => {
      toast.add({
        title: toastTitle("markFailed"),
        description: errorText(error),
        type: "error",
      })
    })
  }

  return (
    <PictureMarkForm
      label={t("video.noteLabel")}
      hint={t("video.noteHint", { time: formatTime(time, t) })}
      noteRef={focusNote}
      note={note}
      setNote={setNote}
      color={pen.color}
      setColor={(color) => {
        onPen({ ...pen, color })
      }}
      shape={pen.shape}
      setShape={(shape) => {
        onPen({ ...pen, shape })
      }}
      disabled={saving}
      canSave={!saving}
      onSave={submit}
      onCancel={onClose}
    />
  )
}
