import { config } from "../config.ts"
import type { Marker, Passage } from "@easter-review-desk/domain-schemas/mark"
import {
  sideParts,
  type DiffPart,
  type TextSide,
  type WordDiff,
} from "./text-view.ts"

export type PassageMark = Marker & { passage: Passage }

export function isPassageMark(mark: Marker): mark is PassageMark {
  return mark.passage !== undefined
}

export type MarkRange = { id: string; start: number; end: number }

export type TextSegment = {
  text: string
  type: DiffPart["type"] | "space"
  start: number
  markIds: string[]
}

type Box = { left: number; top: number; width: number }

export function sideText(parts: WordDiff, side: TextSide): string {
  return sideParts(parts, side)
    .map((part) => part.text)
    .join(" ")
}

export function passageSegments(
  parts: WordDiff,
  side: TextSide,
  passages: MarkRange[]
): TextSegment[] {
  const edges = [
    ...new Set(passages.flatMap(({ start, end }) => [start, end])),
  ].sort((a, b) => a - b)
  const segments: TextSegment[] = []
  let offset = 0

  function append(text: string, type: TextSegment["type"]) {
    const end = offset + text.length
    const cuts = [...edges.filter((edge) => offset < edge && edge < end), end]
    let start = offset
    for (const cut of cuts) {
      segments.push({
        text: text.slice(start - offset, cut - offset),
        type,
        start,
        markIds: passages
          .filter((mark) => mark.start <= start && cut <= mark.end)
          .map((mark) => mark.id),
      })
      start = cut
    }
    offset = end
  }

  sideParts(parts, side).forEach((part, index) => {
    if (index > 0) append(" ", "space")
    append(part.text, part.type)
  })
  return segments
}

export function trimmedPassage(
  text: string,
  side: TextSide,
  start: number,
  end: number
): Passage | null {
  const left = Math.max(0, Math.min(start, end, text.length))
  const right = Math.max(0, Math.min(Math.max(start, end), text.length))
  const selection = text.slice(left, right)
  const quote = selection.trim()
  if (!quote) return null
  const first = left + selection.length - selection.trimStart().length
  return { side, start: first, end: first + quote.length, quote }
}

/** Where the mark button stands for a selection: centred over it, inside its host, measured from the host's corner. */
export function markButtonPlace(
  selection: Box,
  host: Box,
  margin = config.marks.textMarginPx
): { left: number; top: number } {
  const centre = selection.left + selection.width / 2 - host.left
  return {
    left: Math.max(margin, Math.min(Math.max(margin, host.width - margin), centre)),
    top: selection.top - host.top,
  }
}
