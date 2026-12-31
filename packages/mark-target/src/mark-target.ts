export interface Drag {
  id: number
  startX: number
  startY: number
  x: number
  y: number
}

export function draggedRect(drag: Drag | null, threshold: number) {
  if (!drag) return null
  const horizontal = drag.x - drag.startX
  const vertical = drag.y - drag.startY
  if ((horizontal === 0 && vertical === 0) || Math.hypot(horizontal, vertical) < threshold) return null
  return {
    left: Math.min(drag.x, drag.startX),
    top: Math.min(drag.y, drag.startY),
    width: Math.abs(horizontal),
    height: Math.abs(vertical),
  }
}

export function targetAt(x: number, y: number): Element {
  const element = document.elementFromPoint(x, y)
  return element && document.body.contains(element) ? element : document.body
}
