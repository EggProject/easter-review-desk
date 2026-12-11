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
