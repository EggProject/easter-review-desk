import { useReportDraft } from "@/components/review/leave-guard"
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import { PictureMarkList } from "@/components/review/marks/picture-mark-list"
import {
  PictureMarkOverlay,
  type MarkerRect,
} from "@/components/review/marks/picture-mark-overlay"
import { Toggle } from "@/components/ui/toggle"
import { useDesk } from "@/lib/desk-context"
import { defaultMarkColor } from "@/lib/mark-colors"
import type { MarkColor } from "@/lib/types"
import { draftAfterDrag } from "@/lib/image-view"
import { markersOfFrame, pictureMarks } from "@/lib/mark-view"
import type { BatchReview, Frame } from "@/lib/types"

type FramePictureProps = {
  review: BatchReview
  frame: Frame
  marking: boolean
  editing: boolean
  onMarking(pressed: boolean): void
  cancelRef: RefObject<(() => void) | null>
  verdictButtons: ReactNode
  verdictNote: ReactNode
}

function focusNote(node: HTMLTextAreaElement | null) {
  node?.focus()
}

function useFrameMarks({
  review,
  frame,
  marking,
  onMarking,
  cancelRef,
}: FramePictureProps) {
  const { dispatch } = useDesk()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const [draft, setDraft] = useState<
    (MarkerRect & { note: string; color: MarkColor }) | null
  >(null)
  useReportDraft(marking && draft ? "draft" : null)
  const [selectedId, setSelectedId] = useState<string>()
  const marks = pictureMarks(markersOfFrame(review, frame.id))
  function toggle(pressed: boolean) {
    setDraft(null)
    onMarking(pressed)
  }
  function cancel() {
    toggle(false)
    toggleRef.current?.focus()
  }
  useEffect(() => {
    cancelRef.current = cancel
    return () => {
      cancelRef.current = null
    }
  })
  function save() {
    if (!marking || !draft?.note.trim()) return
    dispatch({
      type: "add-marker",
      reviewId: review.id,
      marker: { ...draft, frameId: frame.id },
    })
    toggle(false)
    toggleRef.current?.focus()
  }
  function draw(rect: MarkerRect | null) {
    setDraft((current) => {
      const next = draftAfterDrag(current, rect)
      return next && { ...next, color: current?.color ?? defaultMarkColor }
    })
  }
  function setColor(color: MarkColor) {
    setDraft((current) => current && { ...current, color })
  }
  function setNote(note: string) {
    setDraft((current) => current && { ...current, note })
  }
  return {
    toggleRef,
    draft,
    selectedId,
    setSelectedId,
    marks,
    toggle,
    cancel,
    save,
    draw,
    setNote,
    setColor,
  }
}
export function FramePicture(props: FramePictureProps) {
  const { review, frame, marking, editing, verdictButtons, verdictNote } = props
  const {
    toggleRef,
    draft,
    selectedId,
    setSelectedId,
    marks,
    toggle,
    cancel,
    save,
    draw,
    setNote,
    setColor,
  } = useFrameMarks(props)
  const label = `${frame.page}, ${frame.shot.width} px`
  return (
    <>
      <div className="relative" style={{ maxWidth: frame.shot.width }}>
        <img src={frame.shot.src} alt={label} className="block w-full" />
        <PictureMarkOverlay
          marks={marks}
          label={label}
          selectedId={selectedId}
          onSelect={setSelectedId}
          drawing={marking}
          draft={draft}
          onFinish={draw}
        />
      </div>
      {review.status === "waiting-user" && (
        <div className="flex flex-wrap gap-2">
          {verdictButtons}
          <Toggle
            ref={toggleRef}
            variant="outline"
            pressed={marking}
            disabled={editing}
            onPressedChange={toggle}
          >
            Jelölés rajzolása
          </Toggle>
        </div>
      )}
      {verdictNote}
      {marking && draft && (
        <FrameMarkForm
          draft={draft}
          setNote={setNote}
          setColor={setColor}
          save={save}
          cancel={cancel}
        />
      )}
      <PictureMarkList
        rows={marks.map((marker) => ({ marker }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        emptyText="Ehhez a képhez nincs jelölés"
      />
    </>
  )
}

function FrameMarkForm({
  draft,
  setNote,
  setColor,
  save,
  cancel,
}: {
  draft: MarkerRect & { note: string; color: MarkColor }
  setNote(note: string): void
  setColor(color: MarkColor): void
  save(): void
  cancel(): void
}) {
  return (
    <PictureMarkForm
      noteRef={focusNote}
      color={draft.color}
      setColor={setColor}
      note={draft.note}
      setNote={setNote}
      onSave={save}
      onCancel={cancel}
    />
  )
}
