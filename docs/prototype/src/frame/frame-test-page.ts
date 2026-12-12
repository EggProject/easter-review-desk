import { vi } from "vitest"
import type { DeskMessage, FrameMessage } from "@/lib/html-marks"
import type { Box } from "@/lib/mark-anchor"

export class StubNode {
  tagName: string
  box: Box | null
  id = ""
  parentElement: StubNode | null = null
  children: StubNode[] = []
  style = { cssText: "", touchAction: "" }
  computedStyle = {
    position: "static",
    overflowX: "visible",
    overflowY: "visible",
  }
  scrollWidth = 390
  scrollHeight = 600
  setPointerCapture = vi.fn()

  constructor(
    tagName: string,
    box: Box | null = { left: 10, top: 20, width: 100, height: 40 }
  ) {
    this.tagName = tagName
    this.box = box
  }

  appendChild(child: StubNode) {
    child.parentElement = this
    this.children.push(child)
    return child
  }

  replaceChildren() {
    for (const child of this.children) child.parentElement = null
    this.children = []
  }

  contains(node: StubNode): boolean {
    return this === node || this.children.some((child) => child.contains(node))
  }

  getClientRects() {
    return this.box ? [this.box] : []
  }

  getBoundingClientRect() {
    return this.box ?? { left: 0, top: 0, width: 0, height: 0 }
  }
}

class StubKey extends Event {
  key: string

  constructor(key: string) {
    super("keydown")
    this.key = key
  }
}

class StubPointer extends Event {
  pointerId = 1
  button = 0
  isPrimary = true
  clientX = 15
  clientY = 25
}

type Listener = (event: Event | { source: object; data: DeskMessage }) => void

// The timer draws even when an off-screen frame gets no animation frames.
export function pageWithoutFrames() {
  vi.useFakeTimers()
  const posted: FrameMessage[] = []
  const listeners = new Map<string, Listener>()
  const html = new StubNode("HTML")
  const body = html.appendChild(new StubNode("BODY"))
  const shadow = new StubNode("SHADOW")
  const parent = {
    postMessage: (message: FrameMessage) => posted.push(message),
  }
  const page = {
    body,
    html,
    shadow,
    posted,
    active: null as StubNode | null,
    hit: null as StubNode | null,
    send: (data: DeskMessage) =>
      listeners.get("message")?.({ source: parent, data }),
    key: (key: string) => listeners.get("keydown")?.(new StubKey(key)),
    pointer: (type: string, fields: Partial<StubPointer> = {}) =>
      listeners.get(type)?.(Object.assign(new StubPointer(type), fields)),
    draw: () => vi.advanceTimersByTime(250),
  }
  vi.stubGlobal("window", {
    parent,
    innerWidth: 390,
    addEventListener: (name: string, listener: Listener) =>
      listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
  })
  vi.stubGlobal("document", {
    createElement: (tag: string) =>
      Object.assign(new StubNode(tag), { attachShadow: () => shadow }),
    documentElement: html,
    body,
    get activeElement() {
      return page.active
    },
    addEventListener() {},
    elementFromPoint: () => page.hit,
    querySelectorAll: (selector: string) => query(html, selector),
  })
  vi.stubGlobal(
    "getComputedStyle",
    (element: StubNode) => element.computedStyle
  )
  vi.stubGlobal("KeyboardEvent", StubKey)
  vi.stubGlobal("PointerEvent", StubPointer)
  vi.stubGlobal("requestAnimationFrame", () => 1)
  vi.stubGlobal("cancelAnimationFrame", () => {})
  const Observer = class {
    observe() {}
  }
  vi.stubGlobal("ResizeObserver", Observer)
  vi.stubGlobal("MutationObserver", Observer)
  return page
}

function query(node: StubNode, selector: string): StubNode[] {
  const children = node.children.flatMap((child) => query(child, selector))
  const matches = selector.startsWith("#")
    ? node.id === selector.slice(1)
    : node.tagName.toLowerCase() === selector
  return matches ? [node, ...children] : children
}
