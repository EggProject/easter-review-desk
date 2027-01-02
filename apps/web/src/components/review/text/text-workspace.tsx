import { useTranslation } from "@easter-review-desk/i18n/react"
import { useRef, useState, type RefObject } from "react"
import type { Passage } from "@easter-review-desk/domain-schemas/mark"
import {
  deleteReviewMark,
  editReviewMark,
  saveReviewMark,
} from "@easter-review-desk/review-state/components/review/image/review-mark-api"
import { useRefreshedMarkers } from "@easter-review-desk/review-state/components/review/image/use-refreshed-markers"
import { useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import type { MarkActions } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { reportMarkError } from "@easter-review-desk/review-state/components/review/marks/mark-error"
import { toast } from "@/components/ui/toast"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import { diffStats, wordDiff } from "@easter-review-desk/review-state/lib/text-view"
import { TextControls, type TextLayout } from "./text-controls"
import { TextMarkArea } from "./text-mark-area"
import { TextPanels } from "./text-panels"
import type { TextReview } from "./text-review"
import { usePassageSelection } from "./use-passage-selection"

function useMarkNavigation(
  rootRef: RefObject<HTMLDivElement | null>,
  setSelectedId: (id: string) => void,
  setLayout: (value: TextLayout) => void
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

export function TextWorkspace({
  review,
  layout,
  setLayout,
}: {
  review: TextReview
  layout: TextLayout
  setLayout: (value: TextLayout) => void
}) {
  const { t } = useTranslation("web")
  const { markers: marks, startSave, acknowledge, replace, remove } =
    useRefreshedMarkers(review.markers)
  const [draft, setDraft] = useState<Passage | null>(null)
  useReportDraft(draft ? "draft" : null)
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)
  const pendingSave = useRef(false)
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
    if (pendingSave.current) return
    clearDraft()
    rootRef.current?.focus()
  }
  const selectMark = useMarkNavigation(rootRef, setSelectedId, setLayout)
  async function save() {
    if (pendingSave.current || !waiting || !draft || !note.trim()) return
    pendingSave.current = true
    setSaving(true)
    const startedAt = startSave()
    try {
      const saved = await saveReviewMark(review.id, {
        kind: "text",
        author: "user",
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        note,
        passage: draft,
      })
      acknowledge(saved, startedAt)
    } catch (error) {
      reportMarkError(toast, "markFailed", error)
      return
    } finally {
      pendingSave.current = false
      setSaving(false)
    }
    closeForm()
  }
  const actions: MarkActions = {
    updateMark(reviewId, markerId, change) {
      void editReviewMark(reviewId, markerId, change)
        .then(replace)
        .catch((error: unknown) => {
          reportMarkError(toast, "markFailed", error)
        })
    },
    deleteMark(reviewId, markerId) {
      void deleteReviewMark(reviewId, markerId)
        .then(() => { remove(markerId) })
        .catch((error: unknown) => {
          reportMarkError(toast, "deleteFailed", error)
        })
    },
  }
  const canMark = waiting && layout === "side" && !draft
  const mark =
    canMark && selection
      ? () => {
          setDraft(selection)
        }
      : undefined
  useScreenKeys({
    ...(draft && { Escape: closeForm }),
    ...(mark && { m: mark }),
  })
  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      data-testid="text-workspace"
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
        marks={marks}
        draft={draft}
        selectedId={selectedId}
        beforeRef={beforeRef}
        afterRef={afterRef}
        hostRef={hostRef}
        markButton={
          mark &&
          selection &&
          place && (
            <Button
              type="button"
              size="sm"
              data-passage-side={selection.side}
              data-passage-start={selection.start}
              data-passage-end={selection.end}
              data-passage-quote={selection.quote}
              className="absolute left-0 -translate-x-1/2 -translate-y-[calc(100%+6px)] shadow-md"
              // A transform preserves the fractional midpoint of a selected line.
              style={{ top: place.top, transform: `translateX(${String(place.left)}px)` }}
              // The click must not take the selection it is about.
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={mark}
            >
              {t("editors.text.mark")}{" "}
              <Kbd data-icon="inline-end" className="translate-x-0.5">
                M
              </Kbd>
            </Button>
          )
        }
      />
      <TextMarkArea
        review={review}
        marks={marks}
        draft={draft}
        form={{ note, setNote, closeForm, save, saving }}
        actions={actions}
        selectedId={selectedId}
        selectMark={selectMark}
      />
    </div>
  )
}
