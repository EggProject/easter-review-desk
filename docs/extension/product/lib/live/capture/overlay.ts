import type { Rect } from "@easter-review-desk-mcp/contract/frame/messages"
import { anchorCore, type Box } from "@easter-review-desk-mcp/mark-engine/anchor"
import { dragBox, markText, type Point } from "./mark.ts"
import type { LiveMark } from "./messages.ts"

const markBlue = "oklch(0.546 0.245 262.881)"
const markBlueForeground = "oklch(1 0 0)"

interface Draft {
  id: string
  kind: "element" | "area"
  selector: string
  text: string
  element: Element
  elementFractions: Rect
}

export interface LiveOverlay {
  setPicking(picking: boolean): void
  accept(id: string): void
  discard(id: string): void
  stop(): void
}

interface OverlayOptions {
  onMark(mark: LiveMark): void
}

export function createLiveOverlay(options: OverlayOptions): LiveOverlay {
  const core = anchorCore()
  const layer = document.createElement("desk-live-marks")
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647"
  const shadow = layer.attachShadow({ mode: "closed" })
  document.documentElement.appendChild(layer)

  let picking = false
  let drag: { pointerId: number; start: Point; end: Point } | null = null
  let outline: Element | null = null
  let draft: Draft | null = null
  let committed: Draft[] = []
  let frame = 0

  function viewport(): Box {
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
  }

  function find(selector: string): Element | null {
    try {
      const elements = document.querySelectorAll(selector)
      const element = elements.length === 1 ? elements[0] : null
      return element && !layer.contains(element) && element.getClientRects().length ? element : null
    } catch {
      return null
    }
  }

  function target(x: number, y: number): Element | null {
    const element = document.elementFromPoint(x, y)
    return element && document.body.contains(element) ? element : null
  }

  function currentDrag(): Box | null {
    return drag ? dragBox(drag.start, drag.end) : null
  }

  function drawBox(rect: Box, number?: number) {
    const node = document.createElement("div")
    node.style.cssText =
      `position:fixed;box-sizing:border-box;left:${String(rect.left)}px;top:${String(rect.top)}px;` +
      `width:${String(rect.width)}px;height:${String(rect.height)}px;border:2px solid ${markBlue};`
    if (number !== undefined) {
      const badge = document.createElement("span")
      badge.textContent = String(number)
      badge.style.cssText =
        `position:absolute;left:-2px;top:-2px;transform:translate(-50%,-50%);border-radius:50%;` +
        `background:${markBlue};color:${markBlueForeground};font:bold 12px sans-serif;` +
        `min-width:20px;height:20px;display:grid;place-items:center`
      node.appendChild(badge)
    }
    shadow.appendChild(node)
  }

  function drawDraft(rect: Box) {
    const node = document.createElement("div")
    node.style.cssText =
      `position:fixed;box-sizing:border-box;left:${String(rect.left)}px;top:${String(rect.top)}px;` +
      `width:${String(rect.width)}px;height:${String(rect.height)}px;` +
      `border:2px dashed ${markBlue};`
    shadow.appendChild(node)
  }

  function draw() {
    cancelAnimationFrame(frame)
    frame = 0
    shadow.replaceChildren()
    const view = viewport()
    committed.forEach((mark, index) => {
      const element = find(mark.selector)
      if (!element) return
      const box = core.intersect(core.rectIn(mark.elementFractions, element.getBoundingClientRect()), view)
      if (box) drawBox(box, index + 1)
    })
    if (draft) return
    const dragged = currentDrag()
    if (dragged) {
      drawDraft(dragged)
      return
    }
    if (picking && outline?.getClientRects().length) {
      const box = core.intersect(outline.getBoundingClientRect(), view)
      if (box) drawDraft(box)
    }
  }

  function schedule() {
    if (frame) return
    frame = requestAnimationFrame(draw)
  }

  function publish(input: {
    kind: "element" | "area"
    element: Element
    elementFractions: Rect
    box: Box
  }) {
    const viewportFractions = core.fractionsIn(input.box, viewport())
    const mark: LiveMark = {
      id: crypto.randomUUID(),
      kind: input.kind,
      selector: core.selectorFor(input.element, document.body),
      text: markText(input.element instanceof HTMLElement ? input.element.innerText : ""),
      x: viewportFractions.x,
      y: viewportFractions.y,
      w: viewportFractions.w,
      h: viewportFractions.h,
    }
    draft = {
      id: mark.id,
      kind: input.kind,
      selector: mark.selector,
      text: mark.text,
      element: input.element,
      elementFractions: input.elementFractions,
    }
    // The capture shows the page, not this drawing layer.
    layer.style.opacity = "0"
    outline = null
    schedule()
    options.onMark(mark)
  }

  function finish() {
    const current = drag
    drag = null
    if (!current) return
    const box = dragBox(current.start, current.end)
    if (box) {
      const element = core.enclosing(
        target(box.left + box.width / 2, box.top + box.height / 2) ?? document.body,
        box,
        (node) => node.getBoundingClientRect(),
        document.body,
      )
      publish({
        kind: "area",
        element,
        elementFractions: core.fractionsIn(box, element.getBoundingClientRect()),
        box,
      })
      return
    }
    const element = target(current.end.x, current.end.y)
    if (!element) return
    const visible = core.intersect(element.getBoundingClientRect(), viewport())
    if (!visible) return
    publish({ kind: "element", element, elementFractions: { x: 0, y: 0, w: 1, h: 1 }, box: visible })
  }

  function input(event: Event) {
    if (!picking || draft !== null || !event.isTrusted) return
    if (event instanceof KeyboardEvent) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!(event instanceof PointerEvent)) return
    if (drag && drag.pointerId !== event.pointerId) return
    if (event.type === "pointerdown") {
      if (!event.isPrimary || event.button !== 0) return
      drag = {
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        end: { x: event.clientX, y: event.clientY },
      }
      document.documentElement.setPointerCapture(event.pointerId)
      return
    }
    if (event.type === "pointermove" || event.type === "pointerup") {
      outline = target(event.clientX, event.clientY)
      if (drag) {
        drag.end = { x: event.clientX, y: event.clientY }
        if (event.type === "pointerup") finish()
      }
      schedule()
      return
    }
    if (drag) {
      drag = null
      schedule()
    }
  }

  const events = [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
    "lostpointercapture",
    "mousedown",
    "mouseup",
    "click",
    "dblclick",
    "contextmenu",
    "dragstart",
    "selectstart",
  ]
  for (const name of events) window.addEventListener(name, input, { capture: true, passive: false })
  document.addEventListener("scroll", schedule, true)
  window.addEventListener("resize", schedule)

  return {
    setPicking(value: boolean) {
      if (picking === value) return
      picking = value
      if (!value) {
        drag = null
        outline = null
      }
      schedule()
    },
    accept(id: string) {
      if (draft?.id !== id) return
      committed = [...committed, draft]
      draft = null
      layer.style.opacity = ""
      outline = null
      schedule()
    },
    discard(id: string) {
      if (draft?.id !== id) return
      draft = null
      layer.style.opacity = ""
      outline = null
      schedule()
    },
    stop() {
      picking = false
      drag = null
      outline = null
      draft = null
      layer.style.opacity = ""
      schedule()
    },
  }
}
