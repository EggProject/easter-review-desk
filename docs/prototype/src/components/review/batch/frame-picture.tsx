import { useState, type ReactNode } from "react"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import { PictureMarkList } from "@/components/review/marks/picture-mark-list"
import {
  PictureMarkOverlay,
  type MarkerRect,
} from "@/components/review/marks/picture-mark-overlay"
import { Toggle } from "@/components/ui/toggle"
import { useDesk } from "@/lib/desk-context"
import { markersOfFrame, pictureMarks } from "@/lib/mark-view"
import type { BatchReview, Frame } from "@/lib/types"

type FramePictureProps = {
  review: BatchReview
  frame: Frame
  marking: boolean
  editing: boolean
  onMarking(pressed: boolean): void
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
}: FramePictureProps) {
  const { dispatch } = useDesk()
  const [draft, setDraft] = useState<(MarkerRect & { note: string }) | null>(
    null
  )
  const [selectedId, setSelectedId] = useState<string>()
  const marks = pictureMarks(markersOfFrame(review, frame.id))

  function toggle(pressed: boolean) {
    setDraft(null)
    onMarking(pressed)
  }

  function save() {
    if (!marking || !draft?.note.trim()) return
    dispatch({
      type: "add-marker",
      reviewId: review.id,
      marker: { ...draft, frameId: frame.id },
    })
    toggle(false)
  }

  function draw(rect: MarkerRect | null) {
    setDraft(rect && { ...rect, note: "" })
  }

  function setNote(note: string) {
    setDraft((current) => current && { ...current, note })
  }

  return {
    draft,
    selectedId,
    setSelectedId,
    marks,
    toggle,
    save,
    draw,
    setNote,
  }
}

export function FramePicture(props: FramePictureProps) {
  const { review, frame, marking, editing, verdictButtons, verdictNote } = props
  const {
    draft,
    selectedId,
    setSelectedId,
    marks,
    toggle,
    save,
    draw,
    setNote,
  } = useFrameMarks(props)
  const label = `${frame.page}, ${frame.shot.width} px`

  return (
    <>
      <div className="relative">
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
        <PictureMarkForm
          noteRef={focusNote}
          note={draft.note}
          setNote={setNote}
          onSave={save}
          onCancel={() => toggle(false)}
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
