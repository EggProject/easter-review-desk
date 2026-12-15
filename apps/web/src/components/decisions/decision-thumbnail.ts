import type { DecisionDetail } from "@easter-review-desk-mcp/contract/http/queries/shapes"

export function decisionThumbnail(round: typeof DecisionDetail.Type.round) {
  if (round.sides) {
    const sides = [...round.sides].sort((a, b) => a.id.localeCompare(b.id))
    const direction = round.kind === "single" || sides.length === 2 ? -1 : 1
    const first = sides.find((side) => side.shots.length > 0)
    return first && [...first.shots].sort((a, b) => direction * (a.width - b.width))[0]
  }
  if (round.kind === "variants") {
    return round.current ?? round.options.find((option) => option.shot)?.shot
  }
  if (round.kind === "batch") return round.frames?.[0]?.shot
  return undefined
}
