import type { Marker, MarkShape } from "@easter-review-desk-mcp/contract/domain/mark"

export function markerShape(marker: Pick<Marker, "shape">): MarkShape {
  return marker.shape ?? "rect"
}

export function pictureMarks(marks: Marker[]): Marker[] {
  return marks.filter(
    (mark) => !mark.anchor && !mark.passage && mark.time === undefined
  )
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
