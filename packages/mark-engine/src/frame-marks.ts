import type { DeskMessage, FrameMessage, Rect } from "@easter-review-desk-mcp/contract/frame/messages"
import type { anchorCore, Box } from "./anchor.ts"

export function frameMarks(core: ReturnType<typeof anchorCore>, token: string, deskOrigin: string) {
  const colors = {
    red: { value: "oklch(0.577 0.245 27.325)", foreground: "oklch(1 0 0)" },
    blue: { value: "oklch(0.546 0.245 262.881)", foreground: "oklch(1 0 0)" },
    green: { value: "oklch(0.627 0.194 149.214)", foreground: "oklch(1 0 0)" },
    yellow: {
      value: "oklch(0.852 0.199 91.936)",
      foreground: "oklch(0.145 0 0)",
    },
    purple: { value: "oklch(0.558 0.288 302.321)", foreground: "oklch(1 0 0)" },
  }
  const parent = window.parent
  if (parent === window) return
  type ContractMarks = Extract<DeskMessage, { desk: "marks" }>
  type Marks = Omit<ContractMarks, "marks"> & {
    marks: (Omit<ContractMarks["marks"][number], "color"> & { color?: string })[]
  }
  type Incoming = Marks | Exclude<DeskMessage, ContractMarks>
  function record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
  function rect(value: unknown): value is Record<string, unknown> & Rect {
    return record(value) && [value.x, value.y, value.w, value.h].every(
      (part) => typeof part === "number" && Number.isFinite(part)
    )
  }
  function incoming(value: unknown): value is Incoming {
    if (!record(value)) return false
    switch (value.desk) {
      case "mode": return typeof value.picking === "boolean"
      case "reveal": return typeof value.id === "string"
      case "marks":
        return typeof value.visible === "boolean" && Array.isArray(value.marks) &&
          Array.from(value.marks).every((mark: unknown) => rect(mark) &&
            typeof mark.id === "string" && typeof mark.n === "number" &&
            typeof mark.selector === "string" && typeof mark.selected === "boolean" &&
            (mark.color === undefined || typeof mark.color === "string")) &&
          (value.draft === null || (rect(value.draft) && typeof value.draft.selector === "string"))
      default: return false
    }
  }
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
  // DOM lib types document.body as non-null, though it is null before the body element exists.
  function currentBody(): HTMLElement | null {
    return document.body
  }
  function isColor(value: string): value is keyof typeof colors {
    return Object.hasOwn(colors, value)
  }
  function post(message: FrameMessage) {
    parent.postMessage({ ...message, token }, deskOrigin)
  }
  function find(selector: string): Element | null {
    try {
      const elements = document.querySelectorAll(selector)
      const element = elements.length === 1 ? elements[0] : null
      // A desk message can name the layer or its contents.
      return element &&
        !layer.contains(element) &&
        element.getClientRects().length
        ? element
        : null
    } catch {
      return null
    }
  }
  function box(
    rect: Box,
    selected: boolean,
    dashed: boolean,
    number?: number,
    color?: string
  ) {
    const palette = color && isColor(color) ? colors[color] : colors.blue
    const node = document.createElement("div")
    node.style.cssText = `position:fixed;box-sizing:border-box;left:${String(rect.left)}px;top:${String(rect.top)}px;width:${String(rect.width)}px;height:${String(rect.height)}px;border:${selected ? "3" : "2"}px ${dashed ? "dashed" : "solid"} ${palette.value};`
    if (number !== undefined) {
      const badge = document.createElement("span")
      badge.textContent = String(number)
      badge.style.cssText = `position:absolute;left:-2px;top:-2px;transform:translate(-50%,-50%);border-radius:50%;background:${palette.value};color:${palette.foreground};font: bold 12px sans-serif;min-width:20px;height:20px;display:grid;place-items:center`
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
      currentBody()?.contains(outline) &&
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
        if (rect) box(rect, mark.selected, false, mark.n, mark.color)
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
    const raw =
      "innerText" in element && typeof element.innerText === "string"
        ? element.innerText
        : ""
    const text = raw.replace(/\s+/g, " ").slice(0, 200)
    const anchor = { selector: core.selectorFor(element, document.body), text }
    layer.style.opacity = "0"
    let draftFrame = requestAnimationFrame(() => {
      draftFrame = requestAnimationFrame(postDraft)
    })
    const draftTimer = window.setTimeout(postDraft, 250)

    function postDraft() {
      cancelAnimationFrame(draftFrame)
      clearTimeout(draftTimer)
      const width = window.innerWidth
      if (width < 1) {
        layer.style.opacity = ""
        return
      }
      const height = window.innerHeight
      const marked = clippedRect(rect, element)
      const view =
        marked && core.intersect(marked, { left: 0, top: 0, width, height })
      const fractions = view
        ? {
            x: view.left / width,
            y: view.top / height,
            w: view.width / width,
            h: view.height / height,
          }
        : { x: 0, y: 0, w: 0, h: 0 }
      post({ desk: "draft", anchor, width, view: fractions, ...rect })
    }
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
  // Escape leaves marking while the focus is inside the framed page. Every other key stays with the page.
  function key(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return false
    if (event.key !== "Escape") return false
    if (event.type === "keydown") post({ desk: "draft-cancel" })
    return true
  }
  function input(event: Event) {
    if (!picking || !event.isTrusted || !currentBody()) return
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
  for (const name of events)
    window.addEventListener(name, input, { capture: true, passive: false })
  window.addEventListener(
    "message",
    (event: MessageEvent<unknown>) => {
      if (!event.isTrusted || event.source !== parent || !incoming(event.data)) return
      const message = event.data
      switch (message.desk) {
        case "marks":
          marks = message
          layer.style.opacity = ""
          schedule()
          break
        case "mode":
          mode(message.picking)
          break
        case "reveal": {
          const mark = marks.marks.find((item) => item.id === message.id)
          if (mark) find(mark.selector)?.scrollIntoView({ block: "center" })
          break
        }
      }
    }
  )
  document.addEventListener("scroll", schedule, true)
  document.addEventListener("transitionend", schedule, true)
  document.addEventListener("animationend", schedule, true)
  window.addEventListener("resize", schedule)
  new ResizeObserver(schedule).observe(document.documentElement)
  new MutationObserver(schedule).observe(document.documentElement, {
    characterData: true,
    childList: true,
    subtree: true,
    attributes: true,
  })
  const ready = () => {
    post({ desk: "ready" })
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", ready, { once: true })
  else ready()
  schedule()
}
