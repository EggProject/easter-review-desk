export type Offset = { x: number; y: number }
export type ViewportOffset = Offset & { viewportWidth: number }

export function addFrameOffset(
  offset: Offset,
  rect: { left: number; top: number },
  border: { clientLeft: number; clientTop: number }
): Offset {
  return {
    x: offset.x + rect.left + border.clientLeft,
    y: offset.y + rect.top + border.clientTop,
  }
}
