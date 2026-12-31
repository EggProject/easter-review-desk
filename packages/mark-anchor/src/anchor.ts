import { geometry } from "@easter-review-desk/mark-drawing/config"

export interface AnchorNode {
  tagName: string
  id: string
  parentElement: AnchorNode | null
  children: ArrayLike<AnchorNode>
}

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export type Fractions = { x: number; y: number; w: number; h: number }

export function anchorCore() {
  function typeIndex(element: AnchorNode): number {
    const siblings = element.parentElement?.children
    let index = 1
    if (!siblings) return index
    for (let i = 0; i < siblings.length; i += 1) {
      const sibling = siblings[i]
      if (!sibling) continue
      if (sibling === element) break
      if (sibling.tagName === element.tagName) index += 1
    }
    return index
  }

  // The page's script resolves a selector in the whole document, so the search starts at its top.
  function hasDuplicateId(element: AnchorNode, root: AnchorNode): boolean {
    let top = root
    while (top.parentElement) top = top.parentElement
    const pending = [top]
    let node = pending.pop()
    while (node) {
      if (node !== element && node.id === element.id) return true
      for (let i = 0; i < node.children.length; i += 1) {
        const child = node.children[i]
        if (child) pending.push(child)
      }
      node = pending.pop()
    }
    return false
  }

  function selectorFor(element: AnchorNode, root: AnchorNode): string {
    const path: string[] = []
    let node: AnchorNode | null = element
    while (node) {
      const tag = node.tagName.toLowerCase()
      if (node === root) {
        path.unshift(tag)
        break
      }
      if (/^[A-Za-z][\w-]*$/.test(node.id) && !hasDuplicateId(node, root)) {
        path.unshift("#" + node.id)
        break
      }
      path.unshift(tag + ":nth-of-type(" + String(typeIndex(node)) + ")")
      node = node.parentElement
    }
    return path.join(" > ")
  }

  function clamp(value: number): number {
    return Math.max(0, Math.min(1, value))
  }

  function fractionsIn(rect: Box, box: Box): Fractions {
    if (box.width === 0 || box.height === 0) return { x: 0, y: 0, w: 1, h: 1 }
    const left = rect.left - box.left
    const top = rect.top - box.top
    const x = clamp(left / box.width)
    const y = clamp(top / box.height)
    return {
      x,
      y,
      w: clamp((left + rect.width) / box.width) - x,
      h: clamp((top + rect.height) / box.height) - y,
    }
  }

  function rectIn(fractions: Fractions, box: Box): Box {
    return {
      left: box.left + fractions.x * box.width,
      top: box.top + fractions.y * box.height,
      width: fractions.w * box.width,
      height: fractions.h * box.height,
    }
  }

  function intersect(rect: Box, clip: Box): Box | null {
    const left = Math.max(rect.left, clip.left)
    const top = Math.max(rect.top, clip.top)
    const right = Math.min(rect.left + rect.width, clip.left + clip.width)
    const bottom = Math.min(rect.top + rect.height, clip.top + clip.height)
    if (right <= left || bottom <= top) return null
    return { left, top, width: right - left, height: bottom - top }
  }

  function enclosing<T extends AnchorNode & { parentElement: T | null }>(
    element: T,
    rect: Box,
    boxOf: (node: T) => Box,
    root: T
  ): T {
    const tolerance = geometry.edgeTolerancePx
    let node = element
    while (node !== root) {
      const box = boxOf(node)
      if (
        box.left - tolerance <= rect.left &&
        box.top - tolerance <= rect.top &&
        rect.left + rect.width <= box.left + box.width + tolerance &&
        rect.top + rect.height <= box.top + box.height + tolerance
      )
        return node
      if (!node.parentElement) break
      node = node.parentElement
    }
    return root
  }

  return { selectorFor, fractionsIn, rectIn, intersect, enclosing }
}
