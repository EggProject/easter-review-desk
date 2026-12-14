import type { Marker, Passage } from "@easter-review-desk-mcp/contract/domain/mark"
import type { Review } from "@/lib/types"

export type TextReview = Extract<Review, { kind: "text" }>

export type PassageMark = Marker & { passage: Passage }

export function isPassageMark(mark: Marker): mark is PassageMark {
  return mark.passage !== undefined
}

export function passageMarks(marks: readonly Marker[]): PassageMark[] {
  return marks.filter(isPassageMark).slice().sort((a, b) => a.n - b.n)
}
