import { useReportDraft } from "@/components/review/leave-guard"
import { useRef, useState, type RefObject } from "react"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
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
  const rootRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const parts = wordDiff(review.before.text, review.after.text)
  const stats = diffStats(parts)
  const { beforeRef, afterRef, selection, place, setSelection } =
    usePassageSelection(parts, layout === "side" && !draft, hostRef)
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
    rootRef.current?.focus()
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
    rootRef,
    hostRef,
    parts,
    stats,
    beforeRef,
    afterRef,
    selection,
    place,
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
    rootRef,
    hostRef,
    parts,
    stats,
    beforeRef,
    afterRef,
    selection,
    place,
    waiting,
    selectMark,
  } = useTextWorkspace(review, layout, setLayout)
  const canMark = waiting && layout === "side" && !draft
  const mark = canMark && selection ? () => setDraft(selection) : undefined
  useScreenKeys({
    ...(draft && { Escape: form.closeForm }),
    ...(mark && { m: mark }),
  })
  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className="flex min-w-0 flex-col gap-4 p-4 outline-none"
    >
      <TextControls
        layout={layout}
        layoutDisabled={draft !== null}
        onLayout={(value) => {
          if (value === "combined") clearSelection()
          setLayout(value)
        }}
        stats={stats}
        canMark={canMark}
      />
      <TextPanels
        review={review}
        parts={parts}
        layout={layout}
        draft={draft}
        selectedId={selectedId}
        beforeRef={beforeRef}
        afterRef={afterRef}
        hostRef={hostRef}
        markButton={
          mark &&
          place && (
            <Button
              size="sm"
              className="absolute -translate-x-1/2 -translate-y-[calc(100%+6px)] shadow-md"
              style={place}
              // The click must not take the selection it is about.
              onMouseDown={(event) => event.preventDefault()}
              onClick={mark}
            >
              Megjelölés{" "}
              <Kbd data-icon="inline-end" className="translate-x-0.5">
                M
              </Kbd>
            </Button>
          )
        }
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
