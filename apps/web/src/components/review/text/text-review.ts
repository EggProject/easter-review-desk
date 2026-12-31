import { isPassageMark, type PassageMark } from "@easter-review-desk/review-state/lib/text-view-passage"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Review } from "@easter-review-desk/review-state/lib/types"

export type { PassageMark }

export type TextReview = Extract<Review, { kind: "text" }>

export function passageMarks(marks: readonly Marker[]): PassageMark[] {
  return marks.filter(isPassageMark).slice().sort((a, b) => a.n - b.n)
}
