import type { anchorCore, Box, Fractions } from "./anchor.ts"

export function markAnchors(core: ReturnType<typeof anchorCore>, layer: Element) {
  function find(selector: string): Element | null {
    try {
      const elements = document.querySelectorAll(selector)
      const element = elements.length === 1 ? elements[0] : null
      // A mark can name the layer or its contents.
      return element &&
        !layer.contains(element) &&
        element.getClientRects().length
        ? element
        : null
    } catch {
      return null
    }
  }

  function clippedRect(fractions: Fractions, element: Element): Box | null {
    let rect = core.rectIn(fractions, element.getBoundingClientRect())
    const position = getComputedStyle(element).position
    if (position === "fixed") return rect
    let needsContainingBlock = position === "absolute"
    for (
      let ancestor = element.parentElement;
      ancestor &&
      ancestor !== document.body &&
      ancestor !== document.documentElement;
      ancestor = ancestor.parentElement
    ) {
      const style = getComputedStyle(ancestor)
      if (style.position !== "static") needsContainingBlock = false
      if (
        !needsContainingBlock &&
        (style.overflowX !== "visible" || style.overflowY !== "visible")
      ) {
        const intersection = core.intersect(
          rect,
          ancestor.getBoundingClientRect()
        )
        if (!intersection) return null
        rect = intersection
      }
      if (style.position === "fixed") break
      if (style.position === "absolute") needsContainingBlock = true
    }
    return rect
  }

  return { find, clippedRect }
}
