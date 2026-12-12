import type { anchorCore, Box } from "@/lib/mark-anchor"
import type { DeskMessage, FrameMessage } from "@/lib/html-marks"
import type { toPng as png } from "html-to-image"

export function frameMarks(
  core: ReturnType<typeof anchorCore>,
  toPng: typeof png | undefined,
  token: string
) {
  const parent = window.parent
  if (parent === window) return
  type Marks = Extract<DeskMessage, { desk: "marks" }>
  type Rect = { x: number; y: number; w: number; h: number }
  type Direction = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight"
  const layer = document.createElement("desk-marks-layer")
  layer.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:2147483647"
  const shadow = layer.attachShadow({ mode: "closed" })
  document.documentElement.appendChild(layer)
  let marks: Marks = { desk: "marks", marks: [], draft: null, visible: true }
  let picking = false
  let outline: Element | null = null
  let drag: {
    id: number
    startX: number
    startY: number
    x: number
    y: number
  } | null = null
  let frame = 0
  let timer = 0
  let lastStatus = ""
  let oldTouchAction = ""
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
    "auxclick",
    "contextmenu",
    "dragstart",
    "selectstart",
    "touchstart",
    "touchmove",
    "touchend",
    "keydown",
    "keyup",
    "keypress",
  ]
  function post(message: FrameMessage) {
    // SHORTCUT: the prototype can be opened from a file, so the target origin is "*"; the real desk names its own origin.
    parent.postMessage({ ...message, token }, "*")
  }
  function find(selector: string): Element | null {
    try {
      const elements = document.querySelectorAll(selector)
      const element = elements.length === 1 ? elements[0] : null
      return element &&
        element !== layer &&
        !layer.contains(element) &&
        element.getClientRects().length
        ? element
        : null
    } catch {
      return null
    }
  }
  function box(rect: Box, selected: boolean, dashed: boolean, number?: number) {
    const node = document.createElement("div")
    node.style.cssText = `position:fixed;box-sizing:border-box;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;border:${selected ? 3 : 2}px ${dashed ? "dashed" : "solid"} #d32f2f;`
    if (number !== undefined) {
      const badge = document.createElement("span")
      badge.textContent = String(number)
      badge.style.cssText =
        "position:absolute;left:-2px;top:-2px;transform:translate(-50%,-50%);border-radius:50%;background:#d32f2f;color:white;font: bold 12px sans-serif;min-width:20px;height:20px;display:grid;place-items:center"
      node.appendChild(badge)
    }
    shadow.appendChild(node)
  }
  function clippedRect(fractions: Rect, element: Element): Box | null {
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
  function outlinedElement() {
    if (
      outline &&
      document.body?.contains(outline) &&
      outline.getClientRects().length
    )
      return outline
    return null
  }
  function draggedRect() {
    if (!drag) return null
    const dx = drag.x - drag.startX
    const dy = drag.y - drag.startY
    if (Math.hypot(dx, dy) < 6) return null
    return {
      left: Math.min(drag.x, drag.startX),
      top: Math.min(drag.y, drag.startY),
      width: Math.abs(dx),
      height: Math.abs(dy),
    }
  }
  function draw() {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    frame = 0
    shadow.replaceChildren()
    const found: string[] = []
    for (const mark of marks.marks) {
      const element = find(mark.selector)
      if (!element) continue
      found.push(mark.id)
      if (marks.visible) {
        const rect = clippedRect(mark, element)
        if (rect) box(rect, mark.selected, false, mark.n)
      }
    }
    if (marks.draft) {
      const element = find(marks.draft.selector)
      if (element) {
        const rect = clippedRect(marks.draft, element)
        if (rect) box(rect, true, true)
      }
    }
    const dragged = draggedRect()
    if (dragged) box(dragged, false, true)
    else if (picking) {
      const current = outlinedElement()
      if (current) box(current.getBoundingClientRect(), false, true)
    }
    const status = JSON.stringify([window.innerWidth, [...found].sort()])
    if (status !== lastStatus) {
      lastStatus = status
      post({ desk: "status", width: window.innerWidth, found })
    }
  }
  // A framed page that is off screen gets no animation frames, so a timer keeps the status current there.
  function schedule() {
    if (frame) return
    frame = requestAnimationFrame(draw)
    timer = window.setTimeout(draw, 250)
  }
  function target(x: number, y: number): Element {
    const element = document.elementFromPoint(x, y)
    return element && document.body.contains(element) ? element : document.body
  }
  function sendDraft(element: Element, rect: Rect) {
    const text =
      (element as HTMLElement).innerText?.replace(/\s+/g, " ").slice(0, 200) ??
      ""
    post({
      desk: "draft",
      anchor: { selector: core.selectorFor(element, document.body), text },
      width: window.innerWidth,
      ...rect,
    })
  }
  function finish() {
    if (!drag) return
    const current = drag
    const rect = draggedRect()
    drag = null
    if (!rect) {
      sendDraft(target(current.x, current.y), { x: 0, y: 0, w: 1, h: 1 })
      return
    }
    const element = core.enclosing(
      target(rect.left + rect.width / 2, rect.top + rect.height / 2),
      rect,
      (node) => node.getBoundingClientRect(),
      document.body
    )
    sendDraft(element, core.fractionsIn(rect, element.getBoundingClientRect()))
  }
  function nextOutlined(
    start: Element,
    direction: Direction
  ): Element | undefined {
    if (direction === "ArrowDown")
      return Array.from(start.children).find(
        (child) => child.getClientRects().length
      )
    let next = start
    while (true) {
      const step = core.step(next, direction, document.body)
      if (step === next) return
      if (step.getClientRects().length) return step
      next = step
    }
  }
  function key(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return false
    const directions = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]
    if (
      !directions.includes(event.key) &&
      event.key !== "Enter" &&
      event.key !== "Escape"
    )
      return false
    if (event.type !== "keydown") return true
    const active = document.activeElement
    const start =
      outlinedElement() ??
      (active && document.body.contains(active) ? active : document.body)
    if (directions.includes(event.key)) {
      const next = nextOutlined(start, event.key as Direction)
      if (next) {
        outline = next
        schedule()
      }
    } else if (event.key === "Enter")
      sendDraft(start, { x: 0, y: 0, w: 1, h: 1 })
    else post({ desk: "draft-cancel" })
    return true
  }
  function input(event: Event) {
    if (!picking || !event.isTrusted || !document.body) return
    if (event instanceof KeyboardEvent && !key(event)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!(event instanceof PointerEvent)) return
    if (drag && drag.id !== event.pointerId) return
    if (event.type === "pointerdown") {
      if (!event.isPrimary || event.button !== 0) return
      drag = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
      }
      document.documentElement.setPointerCapture(event.pointerId)
    } else if (event.type === "pointermove" || event.type === "pointerup") {
      outline = target(event.clientX, event.clientY)
      if (drag) {
        drag.x = event.clientX
        drag.y = event.clientY
        if (event.type === "pointerup") finish()
      }
      schedule()
    } else if (
      drag &&
      (event.type === "pointercancel" || event.type === "lostpointercapture")
    ) {
      drag = null
      schedule()
    }
  }
  function mode(value: boolean) {
    if (picking === value) return
    picking = value
    if (value) {
      oldTouchAction = document.documentElement.style.touchAction
      document.documentElement.style.touchAction = "none"
    } else {
      document.documentElement.style.touchAction = oldTouchAction
      drag = null
      outline = null
      schedule()
    }
  }
  function isFixed(element: Element): boolean {
    let node: Element | null = element
    while (node) {
      if (getComputedStyle(node).position === "fixed") return true
      node = node.parentElement
    }
    return false
  }
  async function capture(message: Extract<DeskMessage, { desk: "capture" }>) {
    if (!document.body) {
      post({ desk: "picture-failed", request: message.request })
      return
    }
    const element = find(message.selector)
    const width = document.body.scrollWidth
    const height = document.body.scrollHeight
    if (!toPng || !element || width > 20000 || height > 20000) {
      post({ desk: "picture-failed", request: message.request })
      return
    }
    const origin = isFixed(element)
      ? { left: 0, top: 0 }
      : document.body.getBoundingClientRect()
    const rect = core.rectIn(message, element.getBoundingClientRect())
    try {
      const src = await toPng(document.body, {
        pixelRatio: 1,
        skipFonts: true,
        width,
        height,
        style: { margin: "0" },
        filter: (node) => node !== layer && node.tagName !== "SCRIPT",
      })
      if (src.length > 6000000) {
        post({ desk: "picture-failed", request: message.request })
        return
      }
      post({
        desk: "picture",
        request: message.request,
        src,
        width,
        height,
        x: (rect.left - origin.left) / width,
        y: (rect.top - origin.top) / height,
        w: rect.width / width,
        h: rect.height / height,
      })
    } catch {
      post({ desk: "picture-failed", request: message.request })
    }
  }
  for (const name of events)
    window.addEventListener(name, input, { capture: true, passive: false })
  window.addEventListener("message", (event: MessageEvent<DeskMessage>) => {
    if (!event.isTrusted || event.source !== parent || !event.data) return
    const message = event.data
    if (message.desk === "marks") {
      marks = message
      schedule()
    } else if (message.desk === "mode") mode(message.picking)
    else if (message.desk === "reveal") {
      const mark = marks.marks.find((item) => item.id === message.id)
      if (mark) find(mark.selector)?.scrollIntoView({ block: "center" })
    } else if (message.desk === "capture") void capture(message)
  })
  document.addEventListener("scroll", schedule, true)
  window.addEventListener("resize", schedule)
  new ResizeObserver(schedule).observe(document.documentElement)
  new MutationObserver((records) => {
    if (
      records.some(
        (record) => record.target !== layer && !layer.contains(record.target)
      )
    )
      schedule()
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
  })
  const ready = () => post({ desk: "ready" })
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", ready, { once: true })
  else ready()
  schedule()
}
