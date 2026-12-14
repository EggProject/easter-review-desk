import type {
  MarkColor,
  MarkShape,
  Marker,
} from "@easter-review-desk-mcp/contract/domain/mark"
import type { VariantsReview } from "./variants-review"

/** The marks of one variant option, in drawing order. */
export function markersOfOption(
  review: VariantsReview,
  optionId: string
): Marker[] {
  return review.markers
    .filter((mark) => mark.optionId === optionId)
    .sort((a, b) => a.n - b.n)
}

export type OptionMarkDraft = Pick<
  Marker,
  "x" | "y" | "w" | "h" | "optionId"
> & {
  note: string
  color: MarkColor
  shape: MarkShape
}

/** The marker a finished draft saves: the next number, the person as its author. */
export function savedOptionMark(
  reviewId: string,
  marks: readonly Marker[],
  draft: OptionMarkDraft
): Marker {
  const n = Math.max(0, ...marks.map((mark) => mark.n)) + 1
  return {
    ...draft,
    note: draft.note.trim(),
    id: `m-${reviewId}-${String(n)}`,
    n,
    author: "user",
  }
}
