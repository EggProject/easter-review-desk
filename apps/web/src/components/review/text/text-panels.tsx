import { useTranslation } from "@easter-review-desk/i18n/runtime"
import type { ReactNode, Ref } from "react"
import type { Marker, Passage } from "@easter-review-desk/domain-schemas/mark"
import type { WordDiff } from "@easter-review-desk/review-state/lib/text-view"
import type { TextLayout } from "./text-controls"
import { TextCard } from "./text-card"
import type { TextReview } from "./text-review"

export function TextPanels({
  review,
  parts,
  layout,
  marks,
  draft,
  selectedId,
  beforeRef,
  afterRef,
  hostRef,
  markButton,
}: {
  review: TextReview
  parts: WordDiff
  layout: TextLayout
  marks: readonly Marker[]
  draft: Passage | null
  selectedId?: string
  beforeRef: Ref<HTMLParagraphElement>
  afterRef: Ref<HTMLParagraphElement>
  hostRef: Ref<HTMLDivElement>
  /** Stands over the selected text, see `markButtonPlace`. */
  markButton: ReactNode
}) {
  const { t } = useTranslation("web")
  if (layout === "combined")
    return (
      <div className="flex flex-col gap-2">
        <TextCard title={t("editors.text.changes")} parts={parts} marks={[]} draft={null} />
        {marks.length > 0 && (
          <p className="text-muted-foreground">
            {t("editors.text.sideHint")}
          </p>
        )}
      </div>
    )
  return (
    <div
      ref={hostRef}
      data-testid="text-columns"
      className="relative grid min-w-0 grid-cols-2 gap-4"
    >
      <TextCard
        title={review.before.label}
        parts={parts}
        side="before"
        marks={marks}
        draft={draft}
        selectedId={selectedId}
        textRef={beforeRef}
      />
      <TextCard
        title={review.after.label}
        parts={parts}
        side="after"
        marks={marks}
        draft={draft}
        selectedId={selectedId}
        textRef={afterRef}
      />
      {markButton}
    </div>
  )
}
