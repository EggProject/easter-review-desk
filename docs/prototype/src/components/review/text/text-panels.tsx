import type { ReactNode, Ref } from "react"
import type { wordDiff } from "@/lib/review-logic"
import type { Passage, TextReview } from "@/lib/types"
import { TextCard } from "./text-card"

export function TextPanels({
  review,
  parts,
  layout,
  draft,
  selectedId,
  beforeRef,
  afterRef,
  hostRef,
  markButton,
}: {
  review: TextReview
  parts: ReturnType<typeof wordDiff>
  layout: "side" | "combined"
  draft: Passage | null
  selectedId?: string
  beforeRef: Ref<HTMLParagraphElement>
  afterRef: Ref<HTMLParagraphElement>
  hostRef: Ref<HTMLDivElement>
  /** Stands over the selected text, see `markButtonPlace`. */
  markButton: ReactNode
}) {
  if (layout === "combined")
    return (
      <div className="flex flex-col gap-2">
        <TextCard title="Változások" parts={parts} marks={[]} draft={null} />
        {review.markers.length > 0 && (
          <p className="text-muted-foreground">
            A jelölések az Egymás mellett nézetben látszanak.
          </p>
        )}
      </div>
    )
  return (
    <div ref={hostRef} className="relative grid min-w-0 grid-cols-2 gap-4">
      <TextCard
        title={review.before.label}
        parts={parts}
        side="before"
        marks={review.markers}
        draft={draft}
        selectedId={selectedId}
        textRef={beforeRef}
      />
      <TextCard
        title={review.after.label}
        parts={parts}
        side="after"
        marks={review.markers}
        draft={draft}
        selectedId={selectedId}
        textRef={afterRef}
      />
      {markButton}
    </div>
  )
}
