export type Offset = { x: number; y: number }
export type ViewportOffset = Offset & { viewportWidth: number }

export function addFrameOffset(
  offset: Offset,
  rect: { left: number; top: number },
  border: { clientLeft: number; clientTop: number },
  padding: { paddingLeft: string; paddingTop: string }
): Offset {
  return {
    x:
      offset.x +
      rect.left +
      border.clientLeft +
      parseFloat(padding.paddingLeft),
    y: offset.y + rect.top + border.clientTop + parseFloat(padding.paddingTop),
  }
}
