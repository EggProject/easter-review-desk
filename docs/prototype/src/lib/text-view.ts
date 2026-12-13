import { wordDiff } from "./review-logic"

type Parts = ReturnType<typeof wordDiff>

export function diffStats(parts: Parts): { removed: number; added: number } {
  const count = (type: "removed" | "added") =>
    parts
      .filter((part) => part.type === type)
      .reduce((sum, part) => sum + part.text.split(/\s+/).length, 0)
  return { removed: count("removed"), added: count("added") }
}

export function sideParts(parts: Parts, side: "before" | "after"): Parts {
  return parts.filter(
    (part) =>
      part.type === "same" ||
      part.type === (side === "before" ? "removed" : "added")
  )
}

type Box = { left: number; top: number; width: number }

/** Where the mark button stands for a selection: centred over it, inside its host, measured from the host's corner. */
export function markButtonPlace(
  selection: Box,
  host: Box,
  margin = 70
): { left: number; top: number } {
  const centre = selection.left + selection.width / 2 - host.left
  return {
    left: Math.max(
      margin,
      Math.min(Math.max(margin, host.width - margin), centre)
    ),
    top: selection.top - host.top,
  }
}
