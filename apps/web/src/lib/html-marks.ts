import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { DeskMessage } from "@easter-review-desk-mcp/contract/frame/messages"
import { markerColor } from "./mark-colors"

export function sameWidth(a: number, b: number) {
  return Math.abs(a - b) <= 1
}

export function marksOnPage(marks: readonly Marker[], entryPath: string, page: string) {
  return marks.filter((mark) => mark.anchor && (mark.htmlPage ?? entryPath) === page)
    .sort((a, b) => a.n - b.n)
}

export function deskMarks(
  marks: readonly Marker[],
  selectedId: string | undefined,
): Extract<DeskMessage, { desk: "marks" }>["marks"] {
  return marks.flatMap(({ id, n, anchor, color, x, y, w, h }) => anchor
    ? [{ id, n, selector: anchor.selector, selected: id === selectedId, color: markerColor({ color }), x, y, w, h }]
    : [])
}
