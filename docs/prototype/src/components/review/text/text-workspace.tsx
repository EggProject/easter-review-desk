import { useReportDraft } from "@/components/review/leave-guard"
import { useRef, useState, type RefObject } from "react"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { useDesk } from "@/lib/desk-context"
import { wordDiff } from "@/lib/review-logic"
import { diffStats } from "@/lib/text-view"
import type { Passage, TextReview } from "@/lib/types"
import { TextPanels } from "./text-panels"
import { TextControls } from "./text-controls"
import { TextMarkArea } from "./text-mark-area"
import { usePassageSelection } from "./use-passage-selection"

function useMarkNavigation(
  rootRef: RefObject<HTMLDivElement | null>,
  setSelectedId: (id: string) => void,
  setLayout: (value: "side" | "combined") => void
) {
  return function selectMark(id: string) {
    setSelectedId(id)
    setLayout("side")
    requestAnimationFrame(() => {
      const elements =
        rootRef.current?.querySelectorAll<HTMLElement>("[data-mark-ids]")
      Array.from(elements ?? [])
        .find((element) => element.dataset.markIds?.split(" ").includes(id))
        ?.scrollIntoView({ block: "nearest" })
    })
  }
}

function useTextWorkspace(
  review: TextReview,
  layout: "side" | "combined",
  setLayout: (value: "side" | "combined") => void
) {
  const { dispatch } = useDesk()
  const [draft, setDraft] = useState<Passage | null>(null)
  useReportDraft(draft ? "draft" : null)
  const [note, setNote] = useState("")
  const [selectedId, setSelectedId] = useState<string>()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const parts = wordDiff(review.before.text, review.after.text)
  const stats = diffStats(parts)
  const { beforeRef, afterRef, selection, setSelection } = usePassageSelection(
    parts,
    layout === "side" && !draft
  )
  const waiting = review.status === "waiting-user"
  function clearSelection() {
    setSelection(null)
    document.getSelection()?.removeAllRanges()
  }
  function clearDraft() {
    setDraft(null)
    setNote("")
    clearSelection()
  }
  function closeForm() {
    clearDraft()
    buttonRef.current?.focus()
  }
  const selectMark = useMarkNavigation(rootRef, setSelectedId, setLayout)
  function save() {
    if (!draft || !note.trim()) return
    dispatch({
      type: "add-marker",
      reviewId: review.id,
      marker: { passage: draft, note: note.trim(), x: 0, y: 0, w: 0, h: 0 },
    })
    closeForm()
  }
  return {
    draft,
    setDraft,
    clearSelection,
    form: { note, setNote, closeForm, save },
    selectedId,
    buttonRef,
    rootRef,
    parts,
    stats,
    beforeRef,
    afterRef,
    selection,
    waiting,
    selectMark,
  }
}

type WorkspaceProps = {
  review: TextReview
  layout: "side" | "combined"
  setLayout(value: "side" | "combined"): void
}

export function TextWorkspace({ review, layout, setLayout }: WorkspaceProps) {
  const {
    draft,
    setDraft,
    clearSelection,
    form,
    selectedId,
    buttonRef,
    rootRef,
    parts,
    stats,
    beforeRef,
    afterRef,
    selection,
    waiting,
    selectMark,
  } = useTextWorkspace(review, layout, setLayout)
  useScreenKeys(draft ? { Escape: form.closeForm } : {})
  return (
    <div ref={rootRef} className="flex min-w-0 flex-col gap-4 p-4">
      <TextControls
        layout={layout}
        layoutDisabled={draft !== null}
        onLayout={(value) => {
          if (value === "combined") clearSelection()
          setLayout(value)
        }}
        stats={stats}
        selection={selection}
        enabled={waiting && layout === "side" && !!selection && !draft}
        buttonRef={buttonRef}
        onMark={() => setDraft(selection)}
      />
      <TextPanels
        review={review}
        parts={parts}
        layout={layout}
        draft={draft}
        selectedId={selectedId}
        beforeRef={beforeRef}
        afterRef={afterRef}
      />
      <TextMarkArea
        {...{
          review,
          draft,
          form,
          selectedId,
          selectMark,
        }}
      />
    </div>
  )
}
