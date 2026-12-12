import { afterEach, expect, it, vi } from "vitest"
import { anchorCore } from "@/lib/mark-anchor"
import { frameMarks } from "./frame-marks"

type Listener = (event: { source: unknown; data: unknown }) => void

// A framed page that never gets an animation frame, the way a page that is off screen does not.
function pageWithoutFrames(elements: Record<string, object[]> = {}) {
  const posted: unknown[] = []
  const listeners = new Map<string, Listener>()
  const node = (): object => ({
    style: {},
    appendChild() {},
    replaceChildren() {},
    contains: () => false,
    attachShadow: node,
  })
  const parent = { postMessage: (message: unknown) => posted.push(message) }
  vi.stubGlobal("window", {
    parent,
    innerWidth: 390,
    addEventListener: (name: string, listener: Listener) =>
      listeners.set(name, listener),
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
  })
  vi.stubGlobal("document", {
    createElement: node,
    documentElement: node(),
    body: node(),
    addEventListener() {},
    querySelectorAll: (selector: string) => elements[selector] ?? [],
  })
  vi.stubGlobal("requestAnimationFrame", () => 1)
  vi.stubGlobal("cancelAnimationFrame", () => {})
  const Observer = class {
    observe() {}
  }
  vi.stubGlobal("ResizeObserver", Observer)
  vi.stubGlobal("MutationObserver", Observer)
  return {
    posted,
    send: (data: unknown) =>
      listeners.get("message")?.({ source: parent, data }),
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it("reports which marks it found even when no animation frame comes", () => {
  vi.useFakeTimers()
  const box = { left: 10, top: 20, width: 100, height: 40 }
  const summary = {
    getClientRects: () => [box],
    getBoundingClientRect: () => box,
  }
  const page = pageWithoutFrames({ "#summary": [summary] })
  frameMarks(anchorCore(), undefined)
  expect(page.posted).toEqual([{ desk: "ready", width: 390 }])

  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [
      {
        id: "m1",
        n: 1,
        selector: "#summary",
        selected: false,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      },
      {
        id: "m2",
        n: 2,
        selector: "#gone",
        selected: false,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      },
    ],
  })
  vi.advanceTimersByTime(250)

  expect(page.posted.at(-1)).toEqual({
    desk: "status",
    width: 390,
    found: ["m1"],
  })
})
