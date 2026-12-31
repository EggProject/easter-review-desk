import { markConfig } from "@easter-review-desk/mark-target/config"
import { vi } from "vitest"
import type {
  DeskMessage,
  FrameMessage,
} from "@easter-review-desk/frame-messages/frame-messages"
import type { Box } from "@easter-review-desk/mark-anchor/anchor"

export class StubNode {
  tagName: string
  box: Box | null
  id = ""
  innerText = ""
  textContent = ""
  parentElement: StubNode | null = null
  children: StubNode[] = []
  style = { cssText: "", touchAction: "", opacity: "", setProperty: vi.fn() }
  setAttribute = vi.fn()
  computedStyle = {
    position: "static",
    overflowX: "visible",
    overflowY: "visible",
  }
  clientWidth = 390
  clientHeight = 600
  setPointerCapture = vi.fn()
  scrollIntoView = vi.fn()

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

  remove() {
    const parent = this.parentElement
    if (parent) parent.children = parent.children.filter((child) => child !== this)
    this.parentElement = null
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

class StubKey {
  isTrusted = true
  type = "keydown"
  ctrlKey = false
  altKey = false
  metaKey = false
  preventDefault = vi.fn()
  stopImmediatePropagation() {}
  key: string

  constructor(key: string) {
    this.key = key
  }
}

class StubPointer {
  isTrusted = true
  type: string
  preventDefault = vi.fn()
  stopImmediatePropagation() {}
  constructor(type: string) {
    this.type = type
  }
  pointerId = 1
  button = 0
  isPrimary = true
  clientX = 15
  clientY = 25
}

type PostedMessage = FrameMessage & { token: string }
type Listener = (event: unknown) => void

// The timer draws even when an off-screen frame gets no animation frames.
export function pageWithoutFrames() {
  vi.useFakeTimers()
  const posted: PostedMessage[] = []
  const listeners = new Map<string, Listener>()
  const documentListeners = new Map<string, () => void>()
  const html = new StubNode("HTML")
  const body = html.appendChild(new StubNode("BODY"))
  const shadow = new StubNode("SHADOW")
  const parent = {
    postMessage: (message: PostedMessage) => posted.push(message),
  }
  const page = makePageShape(
    html,
    body,
    shadow,
    posted,
    parent,
    listeners,
    documentListeners
  )
  setupGlobals(page)
  return page
}

function noPresentation(element?: StubNode) {
  throw new Error(`No presentation is set up for ${element?.tagName ?? "the page"}`)
}

function makePageShape(
  html: StubNode,
  body: StubNode,
  shadow: StubNode,
  posted: PostedMessage[],
  parent: { postMessage: (message: PostedMessage) => number },
  listeners: Map<string, Listener>,
  documentListeners: Map<string, () => void>,
  hit: StubNode | null = null
) {
  return {
    body,
    html,
    shadow,
    attachShadow: vi.fn(() => shadow),
    posted,
    parent,
    listeners,
    documentListeners,
    hit,
    send: (data: DeskMessage) =>
      listeners.get("message")?.({
        source: parent,
        data,
        isTrusted: true,
      }),
    key(key: string, type = "keydown", fields: Partial<StubKey> = {}) {
      const event = Object.assign(new StubKey(key), { type }, fields)
      listeners.get(event.type)?.(event)
      return event
    },
    pointer(type: string, fields: Partial<StubPointer> = {}) {
      const event = Object.assign(new StubPointer(type), fields)
      listeners.get(type)?.(event)
      return event
    },
    scroll: () => documentListeners.get("scroll")?.(),
    draw: () => vi.advanceTimersByTime(markConfig.timing.redrawMs),
    frameRequests: 0,
    runFrame: () => {},
    // Without an element, presents the ones that wait for their presentation.
    present: noPresentation,
    resize: () => {},
    mutate: () => {},
  }
}

function setupGlobals(page: ReturnType<typeof makePageShape>) {
  const { parent, listeners, documentListeners, html, body } = page
  vi.stubGlobal("window", {
    parent,
    innerWidth: 390,
    innerHeight: 600,
    addEventListener: (name: string, listener: Listener) =>
      listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
  })
  vi.stubGlobal("document", {
    createElement: (tag: string) =>
      Object.assign(new StubNode(tag), { attachShadow: page.attachShadow }),
    documentElement: html,
    body,
    readyState: "complete",
    currentScript: { remove: vi.fn() },
    addEventListener(name: string, listener: () => void) {
      documentListeners.set(name, listener)
    },
    elementFromPoint: () => page.hit,
    querySelectorAll: (selector: string) => query(html, selector),
  })
  vi.stubGlobal(
    "getComputedStyle",
    (element: StubNode) => element.computedStyle
  )
  vi.stubGlobal("KeyboardEvent", StubKey)
  vi.stubGlobal("PointerEvent", StubPointer)
  setupFrames(page)
  setupPresentation(page)
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        page.resize = callback
      }
      observe() {}
    }
  )
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(callback: () => void) {
        page.mutate = callback
      }
      observe() {}
    }
  )
}

function query(node: StubNode, selector: string): StubNode[] {
  const children = node.children.flatMap((child) => query(child, selector))
  const matches = selector.startsWith("#")
    ? node.id === selector.slice(1)
    : node.tagName.toLowerCase() === selector
  return matches ? [node, ...children] : children
}

function setupFrames(page: ReturnType<typeof makePageShape>) {
  const pending = new Map<number, FrameRequestCallback>()
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    page.frameRequests += 1
    pending.set(page.frameRequests, callback)
    return page.frameRequests
  })
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    pending.delete(id)
  })
  page.runFrame = () => {
    const callbacks = [...pending.values()]
    pending.clear()
    callbacks.forEach((callback) => {
      callback(0)
    })
  }
}

function setupPresentation(page: ReturnType<typeof makePageShape>) {
  const observers = new Set<() => void>()
  let entries: { element: StubNode }[] = []
  vi.stubGlobal("PerformanceObserver", class {
    notify: () => void
    constructor(callback: (list: { getEntries(): typeof entries }) => void) {
      this.notify = () => { callback({ getEntries: () => entries }) }
    }
    observe() { observers.add(this.notify) }
    disconnect() { observers.delete(this.notify) }
  })
  page.present = (element) => {
    entries = (element ? [element] : page.html.children).map((node) => ({ element: node }))
    for (const notify of [...observers]) notify()
  }
}
