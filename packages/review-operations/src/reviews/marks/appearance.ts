import type { MarkerResponse } from "@easter-review-desk/http-contract/reviews/responses"
import type { ReviewKind } from "@easter-review-desk/domain-schemas/review"

export const markAppearance = (kind: ReviewKind, mark: Pick<MarkerResponse, "w" | "h" | "anchor" | "color" | "shape">) => {
  if (kind === "text" || (kind === "video" && (mark.w === 0 || mark.h === 0))) return {}
  const color = mark.color === undefined ? {} : { color: mark.color }
  if (kind === "html" || mark.anchor !== undefined || mark.shape === undefined) return color
  return { ...color, shape: mark.shape }
}
