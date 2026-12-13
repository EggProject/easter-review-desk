import type { wordDiff } from "./review-logic"
import { sideParts } from "./text-view"
import type {
  BatchReview,
  HtmlReview,
  Marker,
  MarkShape,
  Passage,
  VariantsReview,
} from "./types"

type Parts = ReturnType<typeof wordDiff>
type Side = Passage["side"]
type Range = { id: string; start: number; end: number }
type Segment = {
  text: string
  type: Parts[number]["type"] | "space"
  start: number
  markIds: string[]
}

export function markerShape(marker: Pick<Marker, "shape">): MarkShape {
  return marker.shape ?? "rect"
}

/** Whether a frame was drawn for the mark. A video mark may stand for a moment only. */
export function hasFrame(marker: Pick<Marker, "w" | "h">): boolean {
  return marker.w > 0 && marker.h > 0
}

export function pictureMarks(marks: Marker[]): Marker[] {
  return marks.filter(
    (mark) => !mark.anchor && !mark.passage && mark.time === undefined
  )
}

export function markersOfFrame(review: BatchReview, frameId: string): Marker[] {
  return review.markers
    .filter((mark) => mark.frameId === frameId)
    .sort((a, b) => a.n - b.n)
}

export function markersOfOption(
  review: VariantsReview,
  optionId: string
): Marker[] {
  return review.markers
    .filter((mark) => mark.optionId === optionId)
    .sort((a, b) => a.n - b.n)
}

export function markersOfPane(review: HtmlReview, paneId: "a" | "b"): Marker[] {
  return review.markers
    .filter((mark) => mark.sideId === paneId && mark.anchor)
    .sort((a, b) => a.n - b.n)
}

export function sideText(parts: Parts, side: Side): string {
  return sideParts(parts, side)
    .map((part) => part.text)
    .join(" ")
}

export function passageSegments(
  parts: Parts,
  side: Side,
  passages: Range[]
): Segment[] {
  const edges = [
    ...new Set(passages.flatMap(({ start, end }) => [start, end])),
  ].sort((a, b) => a - b)
  const segments: Segment[] = []
  let offset = 0

  function append(text: string, type: Segment["type"]) {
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
  side: Side,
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

export function shortQuote(quote: string): string {
  return quote.length <= 60 ? quote : `${quote.slice(0, 60)}…`
}

/**
 * Which of the two mark controls of a viewer can act: the switch that shows the marks and the
 * toggle that draws one. A control that cannot act is shown disabled. A mark saved while the
 * marks are hidden would not appear, and the marks cannot be hidden while one is being drawn.
 */
export function markControls(state: {
  /** The view can show marks at all. */
  showable: boolean
  /** The person may add a mark now. */
  markable: boolean
  visible: boolean
  drawing: boolean
}): { canDraw: boolean; canToggleVisible: boolean } {
  return {
    canDraw: state.showable && state.markable && state.visible,
    canToggleVisible: state.showable && !state.drawing,
  }
}
