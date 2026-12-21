import { markConfig } from "../src/config.ts"
import { readFileSync } from "node:fs"
import { afterEach, expect, it, vi } from "vitest"
import { parseFrameMessage } from "../../../docs/prototype/src/lib/html-marks.ts"
import { anchorCore } from "../src/anchor.ts"
import { frameMarks } from "../src/frame-marks.ts"
import { pageWithoutFrames, StubNode } from "./frame-test-page.ts"

const token = "0123456789abcdef0123456789abcdef"
const whole = { x: 0, y: 0, w: 1, h: 1 }
function pickingPage() {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({ desk: "mode", picking: true })
  return Object.assign(page, {
    drafts: () => page.posted.filter(({ desk }) => desk === "draft"),
  })
}

function click(page: ReturnType<typeof pickingPage>) {
  page.pointer("pointerdown")
  page.pointer("pointerup")
}

function add(parent: StubNode, id: string, box?: StubNode["box"]) {
  const node = new StubNode("DIV", box)
  node.id = id
  return parent.appendChild(node)
}

function mark(selector: string, id: string) {
  return { selector, id, n: 1, selected: false, ...whole }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it("ignores malformed marks messages without throwing or drawing", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  page.listeners.get("message")?.({
    source: page.parent,
    data: { desk: "marks" },
    isTrusted: true,
  })
  expect(() => page.draw()).not.toThrow()
  expect(page.shadow.children).toHaveLength(0)
})

it("ignores sparse mark arrays without throwing or drawing", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  page.listeners.get("message")?.({
    source: page.parent,
    data: { desk: "marks", visible: true, draft: null, marks: Array(1) },
    isTrusted: true,
  })
  expect(() => page.draw()).not.toThrow()
  expect(page.shadow.children).toHaveLength(0)
})

it("sends frame messages only to the trusted desk origin", () => {
  const page = pageWithoutFrames()
  const post = vi.spyOn(page.parent, "postMessage")
  frameMarks(anchorCore(), token, "https://desk.example")
  expect(post).toHaveBeenCalledWith({ desk: "ready", token }, "https://desk.example")
})

it("posts a ready message the desk accepts", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  expect(parseFrameMessage(page.posted[0], token)).toEqual({ desk: "ready" })
})

it("posts a zero width status that the desk rejects", () => {
  const page = pageWithoutFrames()
  Object.assign(window, { innerWidth: 0 })
  frameMarks(anchorCore(), token, "https://desk.example")
  page.draw()
  const status = page.posted.at(-1)
  expect(status).toEqual({ desk: "status", token, width: 0, found: [] })
  expect(parseFrameMessage(status, token)).toBeUndefined()
})

it("reports which marks it found even when no animation frame comes", () => {
  const page = pageWithoutFrames()
  add(page.body, "summary")
  frameMarks(anchorCore(), token, "https://desk.example")
  expect(page.posted).toEqual([{ desk: "ready", token }])

  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#summary", "m1"), mark("#gone", "m2")],
  })
  page.draw()

  expect(page.posted.at(-1)).toEqual({
    desk: "status",
    token,
    width: 390,
    found: ["m1"],
  })
  expect(page.shadow.children).toHaveLength(1)
  expect(page.shadow.children[0]?.style.cssText).toContain(
    "left:10px;top:20px;width:100px;height:40px;"
  )
})

it("does not start a drag with the secondary button", () => {
  const page = pickingPage()
  page.pointer("pointerdown", { button: 2 })
  page.pointer("pointerup", { button: 2 })
  expect(page.html.setPointerCapture).not.toHaveBeenCalled()
  expect(page.drafts()).toEqual([])
})

it("reveals a known mark and ignores an unknown mark", () => {
  const page = pageWithoutFrames()
  const target = add(page.body, "target")
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#target", "m1")],
  })

  page.send({ desk: "reveal", id: "unknown" })
  expect(target.scrollIntoView).not.toHaveBeenCalled()
  page.send({ desk: "reveal", id: "m1" })
  expect(target.scrollIntoView.mock.calls).toEqual([[{ block: "center" }]])
})

it("reports hidden marks as found without drawing their boxes", () => {
  const page = pageWithoutFrames()
  add(page.body, "target")
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: false,
    draft: null,
    marks: [mark("#target", "m1")],
  })
  page.draw()

  expect(page.shadow.children).toHaveLength(0)
  expect(page.posted.at(-1)).toEqual({
    desk: "status",
    token,
    width: 390,
    found: ["m1"],
  })
})

it("removes the outline and releases input when picking ends", () => {
  const page = pickingPage()
  page.hit = add(page.body, "target")
  expect(page.pointer("pointermove").preventDefault).toHaveBeenCalledOnce()
  page.draw()
  expect(page.shadow.children).toHaveLength(1)

  page.send({ desk: "mode", picking: false })
  page.draw()
  expect(page.shadow.children).toHaveLength(0)
  expect(page.pointer("pointerdown").preventDefault).not.toHaveBeenCalled()
  expect(page.key("Escape").preventDefault).not.toHaveBeenCalled()
  expect(page.posted.some(({ desk }) => desk === "draft-cancel")).toBe(false)
  expect(page.drafts()).toEqual([])
})

it.each(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " "])(
  "leaves the %s key to the page while picking",
  (name) => {
    const page = pickingPage()
    page.hit = add(page.body, "target")
    page.pointer("pointermove")
    const count = page.posted.length
    for (const type of ["keydown", "keypress", "keyup"])
      expect(page.key(name, type).preventDefault).not.toHaveBeenCalled()
    expect(page.posted).toHaveLength(count)
    page.draw()
    expect(page.shadow.children[0]?.style.cssText).toContain("width:100px")
    expect(page.drafts()).toEqual([])
  }
)

it("reports the new width after a resize", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  page.draw()
  expect(page.posted.at(-1)).toMatchObject({ desk: "status", width: 390 })

  Object.assign(window, { innerWidth: 640 })
  page.listeners.get("resize")?.(undefined)
  page.draw()
  expect(page.posted.at(-1)).toEqual({
    desk: "status",
    token,
    width: 640,
    found: [],
  })
})

it("does not start a drag with a non-primary pointer", () => {
  const page = pickingPage()
  page.pointer("pointerdown", { pointerId: 2, isPrimary: false })
  page.pointer("pointerup", { pointerId: 2, isPrimary: false })
  expect(page.drafts()).toEqual([])
  expect(page.html.setPointerCapture).not.toHaveBeenCalled()
})

it.each(["pointercancel", "lostpointercapture"])(
  "drops a drag on %s and redraws",
  (type) => {
    const page = pickingPage()
    page.pointer("pointerdown")
    page.pointer("pointermove", { clientX: 45, clientY: 45 })
    page.draw()
    expect(page.shadow.children[0]?.style.cssText).toContain("width:30px")
    page.pointer(type)
    page.draw()
    expect(page.shadow.children[0]?.style.cssText).toContain("width:100px")
    expect(page.drafts()).toEqual([])
    page.pointer("pointerup")
    expect(page.drafts()).toEqual([])
  }
)

it("posts one draft on release of the main button", () => {
  const page = pickingPage()
  page.pointer("pointerdown")
  expect(page.drafts()).toEqual([])
  page.pointer("pointerup")
  page.runFrame()
  page.runFrame()
  expect(page.drafts()).toEqual([
    {
      desk: "draft",
      token,
      anchor: { selector: "body", text: "" },
      width: 390,
      view: { x: 10 / 390, y: 20 / 600, w: 100 / 390, h: 40 / 600 },
      ...whole,
    },
  ])
})

it("keeps the active drag when another pointer or button is pressed", () => {
  const page = pickingPage()
  page.pointer("pointerdown")
  page.pointer("pointerdown", { button: 2, clientX: 60 })
  page.pointer("pointerdown", { pointerId: 2, isPrimary: false })
  page.pointer("pointermove", { pointerId: 2, isPrimary: false, clientX: 60 })
  page.pointer("pointerup", { pointerId: 2, isPrimary: false })
  page.pointer("pointercancel", { pointerId: 2, isPrimary: false })
  page.pointer("lostpointercapture", { pointerId: 2, isPrimary: false })
  page.draw()
  expect(page.shadow.children).toHaveLength(0)
  expect(page.drafts()).toEqual([])
  expect(page.html.setPointerCapture.mock.calls).toEqual([[1]])
  page.pointer("pointerup", { clientX: 65, clientY: 45 })
  page.runFrame()
  page.runFrame()
  expect(page.drafts()).toMatchObject([{ x: 0.05, y: 0.125, w: 0.5, h: 0.5 }])
})

it("drops the outline after the outlined element is removed", () => {
  const page = pickingPage()
  page.hit = add(page.body, "removed")
  page.pointer("pointermove")
  page.draw()
  expect(page.shadow.children).toHaveLength(1)
  page.body.replaceChildren()
  page.mutate()
  page.draw()
  expect(page.shadow.children).toHaveLength(0)
})

it("clips saved marks and the draft while reporting fully clipped marks as found", () => {
  const page = pageWithoutFrames()
  const panel = add(page.body, "panel")
  panel.computedStyle.overflowY = "auto"
  add(panel, "outside", { left: 120, top: 20, width: 100, height: 40 })
  add(panel, "partial", { left: 60, top: 20, width: 100, height: 40 })
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: { selector: "#partial", ...whole },
    marks: [mark("#outside", "m1"), mark("#partial", "m2")],
  })
  page.draw()
  expect(page.posted.at(-1)).toEqual({
    desk: "status",
    token,
    width: 390,
    found: ["m1", "m2"],
  })
  const styles = page.shadow.children.map((node) => node.style.cssText)
  expect(styles).toEqual([
    expect.stringContaining("width:50px"),
    expect.stringContaining("width:50px"),
  ])
})

it("intersects every clipping ancestor below the body", () => {
  const page = pageWithoutFrames()
  page.body.box = { left: 0, top: 0, width: 10, height: 10 }
  page.body.computedStyle.overflowY = "hidden"
  const outer = add(page.body, "outer", {
    left: 20,
    top: 20,
    width: 80,
    height: 50,
  })
  outer.computedStyle.overflowX = "hidden"
  const inner = add(outer, "inner", {
    left: 10,
    top: 30,
    width: 100,
    height: 50,
  })
  inner.computedStyle.overflowY = "auto"
  add(inner, "target", { left: 10, top: 10, width: 120, height: 80 })
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#target", "m1")],
  })
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain(
    "left:20px;top:30px;width:80px;height:40px;"
  )
})

it.each([
  {
    position: "fixed",
    parentPosition: "relative",
    panelPosition: "relative",
    width: 100,
  },
  {
    position: "absolute",
    parentPosition: "static",
    panelPosition: "static",
    width: 100,
  },
  {
    position: "absolute",
    parentPosition: "relative",
    panelPosition: "static",
    width: 50,
  },
  {
    position: "absolute",
    parentPosition: "static",
    panelPosition: "relative",
    width: 50,
  },
])(
  "clips a mark with position $position through $parentPosition and $panelPosition ancestors",
  ({ position, parentPosition, panelPosition, width }) => {
    const page = pageWithoutFrames()
    const panel = add(page.body, "panel")
    panel.computedStyle = {
      position: panelPosition,
      overflowX: "hidden",
      overflowY: "visible",
    }
    const parent = add(panel, "parent")
    parent.computedStyle.position = parentPosition
    const target = add(parent, "target", {
      left: 60,
      top: 20,
      width: 100,
      height: 40,
    })
    target.computedStyle.position = position
    frameMarks(anchorCore(), token, "https://desk.example")
    page.send({
      desk: "marks",
      visible: true,
      draft: null,
      marks: [mark("#target", "m1")],
    })
    page.draw()
    expect(page.shadow.children[0]?.style.cssText).toContain(
      `width:${String(width)}px`
    )
  }
)

it("skips every clipper outside a fixed ancestor", () => {
  const page = pageWithoutFrames()
  const panel = add(page.body, "panel")
  panel.computedStyle.overflowX = "hidden"
  panel.computedStyle.position = "relative"
  const parent = add(panel, "parent")
  parent.computedStyle.position = "fixed"
  add(parent, "target", { left: 60, top: 20, width: 100, height: 40 })
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#target", "m1")],
  })
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("width:100px")
})

it("skips a static clipper outside an absolutely positioned ancestor", () => {
  const page = pageWithoutFrames()
  const panel = add(page.body, "panel")
  panel.computedStyle.overflowX = "hidden"
  const parent = add(panel, "parent")
  parent.computedStyle.position = "absolute"
  add(parent, "target", { left: 60, top: 20, width: 100, height: 40 })
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#target", "m1")],
  })
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("width:100px")
})

it("rejects untrusted events and keeps the original parent", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  const other = { postMessage: vi.fn() }
  Object.assign(window, { parent: other })
  page.listeners.get("message")?.({
    source: page.parent,
    data: { desk: "mode", picking: true },
    isTrusted: false,
  })
  page.pointer("pointerdown")
  page.pointer("pointerup")
  expect(page.posted).toHaveLength(1)
  page.send({ desk: "mode", picking: true })
  page.pointer("pointerdown", { isTrusted: false })
  page.pointer("pointerup", { isTrusted: false })
  page.listeners.get("keydown")?.({ isTrusted: false })
  expect(page.posted).toHaveLength(1)
  page.key("Escape")
  expect(page.posted.at(-1)).toEqual({ desk: "draft-cancel", token })
  expect(other.postMessage).not.toHaveBeenCalled()
  expect(page.posted.every((message) => message.token === token)).toBe(true)
})

it("sets and restores touch action in marking mode", () => {
  const page = pageWithoutFrames()
  page.html.style.touchAction = "pan-x"
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({ desk: "mode", picking: true })
  expect(page.html.style.touchAction).toBe("none")
  page.send({ desk: "mode", picking: false })
  expect(page.html.style.touchAction).toBe("pan-x")
})

it.each(["duplicate", "no box"])("does not draw a selector with %s", (kind) => {
  const page = pageWithoutFrames()
  add(page.body, "target", kind === "no box" ? null : undefined)
  if (kind === "duplicate") add(page.body, "target")
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#target", "m1")],
  })
  page.draw()
  expect(page.posted.at(-1)).toMatchObject({ desk: "status", found: [] })
  expect(page.shadow.children).toHaveLength(0)
})

it("normalizes and truncates draft anchor text", () => {
  const page = pickingPage()
  page.body.innerText = "first \n  second " + "x".repeat(210)
  click(page)
  page.runFrame()
  page.runFrame()
  expect(page.drafts()).toMatchObject([
    { anchor: { text: ("first second " + "x".repeat(210)).slice(0, 200) } },
  ])
})

it("takes every Escape event and cancels once", () => {
  const page = pickingPage()
  const count = page.posted.length
  for (const type of ["keydown", "keypress", "keyup"])
    expect(page.key("Escape", type).preventDefault).toHaveBeenCalledOnce()
  expect(page.posted.slice(count)).toEqual([{ desk: "draft-cancel", token }])
})

it.each(["ctrlKey", "altKey", "metaKey"] as const)(
  "leaves Escape with %s alone",
  (modifier) => {
    const page = pickingPage()
    const count = page.posted.length
    expect(
      page.key("Escape", "keydown", { [modifier]: true }).preventDefault
    ).not.toHaveBeenCalled()
    expect(page.posted).toHaveLength(count)
  }
)

it("draws selected borders and numbered badges", () => {
  const page = pageWithoutFrames()
  add(page.body, "target")
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [
      mark("#target", "m1"),
      { ...mark("#target", "m2"), n: 2, selected: true },
    ],
  })
  page.draw()
  expect(page.shadow.children.map((node) => node.style.cssText)).toEqual([
    expect.stringContaining("border:2px"),
    expect.stringContaining("border:3px"),
  ])
  expect(
    page.shadow.children.map((node) => node.children[0]?.textContent)
  ).toEqual(["1", "2"])
})

it("rejects a mark targeting the layer", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("desk-marks-layer", "m1")],
  })
  page.draw()
  expect(page.posted.at(-1)).toMatchObject({ desk: "status", found: [] })
  expect(page.shadow.children).toHaveLength(0)
})

it.each(["scroll", "resize observer", "mutation"])(
  "redraws after %s",
  (event) => {
    const page = pageWithoutFrames()
    const target = add(page.body, "target")
    frameMarks(anchorCore(), token, "https://desk.example")
    page.send({
      desk: "marks",
      visible: true,
      draft: null,
      marks: [mark("#target", "m1")],
    })
    page.draw()
    expect(page.shadow.children[0]?.style.cssText).toContain("left:10px")
    target.box = { left: 30, top: 20, width: 100, height: 40 }
    if (event === "scroll") page.documentListeners.get("scroll")?.()
    if (event === "resize observer") page.resize()
    if (event === "mutation") page.mutate()
    page.draw()
    expect(page.shadow.children[0]?.style.cssText).toContain("left:30px")
  }
)

it.each(["transitionend", "animationend"])("redraws after %s", (event) => {
  const page = pageWithoutFrames()
  const target = add(page.body, "target")
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#target", "m1")],
  })
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("left:10px")
  target.box = { left: 30, top: 20, width: 100, height: 40 }
  page.documentListeners.get(event)?.()
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("left:30px")
})

it("posts status only when width or found marks change", () => {
  const page = pageWithoutFrames()
  add(page.body, "target")
  frameMarks(anchorCore(), token, "https://desk.example")
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#target", "m1")],
  })
  page.draw()
  page.mutate()
  page.draw()
  expect(page.posted.filter((item) => item.desk === "status")).toHaveLength(1)
  Object.assign(window, { innerWidth: 640 })
  page.resize()
  page.draw()
  expect(page.posted.filter((item) => item.desk === "status")).toHaveLength(2)
  page.body.replaceChildren()
  page.mutate()
  page.draw()
  expect(page.posted.filter((item) => item.desk === "status")).toEqual([
    { desk: "status", token, width: 390, found: ["m1"] },
    { desk: "status", token, width: 640, found: ["m1"] },
    { desk: "status", token, width: 640, found: [] },
  ])
})

it("reports status at the redraw deadline without animation frames", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  const deadline = markConfig.timing.redrawMs
  const before = Math.max(0, deadline - 1)
  if (before) vi.advanceTimersByTime(before)
  expect(page.posted.map(({ desk }) => desk)).toEqual(["ready"])
  vi.advanceTimersByTime(deadline - before)
  expect(page.posted.map(({ desk }) => desk)).toEqual(["ready", "status"])
})

it("cancels the timer after an animation frame draws", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  page.runFrame()
  const first = page.shadow.children
  page.draw()
  expect(page.shadow.children).toBe(first)
})

it("cancels the animation frame after the timer draws", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  page.draw()
  const first = page.shadow.children
  page.runFrame()
  expect(page.shadow.children).toBe(first)
})

it("requests only one frame while a redraw is pending", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), token, "https://desk.example")
  page.mutate()
  expect(page.frameRequests).toBe(1)
})

it.each([
  {
    end: 65,
    selector: "#child",
    x: 10 / 110,
    y: 0.25,
    w: 55 / 110 - 10 / 110,
    h: 0.5,
  },
  { end: 135, selector: "body", x: 0.125, y: 0.375, w: 115 / 160, h: 0.25 },
])(
  "anchors a drag ending at $end to $selector",
  ({ end, selector, x, y, w, h }) => {
    const page = pickingPage()
    page.body.box = { left: 0, top: 0, width: 160, height: 80 }
    page.hit = add(page.body, "child", {
      left: 10,
      top: 20,
      width: 110,
      height: 40,
    })
    page.pointer("pointerdown", { clientX: 20, clientY: 30 })
    page.pointer("pointerup", { clientX: end, clientY: 50 })
    page.runFrame()
    page.runFrame()
    expect(page.drafts()).toMatchObject([{ anchor: { selector }, x, y, w, h }])
  }
)

it("hides the layer until two frames pass and restores it on marks", () => {
  const page = pickingPage()
  const layer = page.html.children.find(
    (node) => node.tagName === "desk-marks-layer"
  )
  click(page)
  expect(layer?.style.opacity).toBe("0")
  expect(page.drafts()).toEqual([])
  page.runFrame()
  expect(page.drafts()).toEqual([])
  page.runFrame()
  expect(page.drafts()).toHaveLength(1)
  page.send({ desk: "marks", visible: true, marks: [], draft: null })
  expect(layer?.style.opacity).toBe("")
})

it.each(["click", "drag"])(
  "hides the layer before posting a draft from %s",
  (input) => {
    const page = pickingPage()
    const layer = page.html.children.find(
      (node) => node.tagName === "desk-marks-layer"
    )
    page.pointer("pointerdown")
    page.pointer("pointerup", { clientX: input === "drag" ? 45 : 15 })

    expect(layer?.style.opacity).toBe("0")
    expect(page.drafts()).toEqual([])
    page.runFrame()
    expect(layer?.style.opacity).toBe("0")
    expect(page.drafts()).toEqual([])
    page.runFrame()
    expect(page.drafts()).toHaveLength(1)
  }
)

it.each([
  {
    left: 30,
    expected: { x: 30 / 390, y: 20 / 600, w: 100 / 390, h: 40 / 600 },
  },
  {
    left: 340,
    expected: { x: 340 / 390, y: 20 / 600, w: 50 / 390, h: 40 / 600 },
  },
  { left: 400, expected: { x: 0, y: 0, w: 0, h: 0 } },
])(
  "reports the visible part of a marked box at $left",
  ({ left, expected }) => {
    const page = pickingPage()
    page.hit = add(page.body, "target", {
      left,
      top: 20,
      width: 100,
      height: 40,
    })
    click(page)
    page.runFrame()
    page.runFrame()
    expect(page.drafts()).toMatchObject([{ view: expected }])
  }
)

it.each([
  {
    edge: "top",
    top: -10,
    expected: { x: 10 / 390, y: 0, w: 100 / 390, h: 30 / 600 },
  },
  {
    edge: "bottom",
    top: 580,
    expected: { x: 10 / 390, y: 580 / 600, w: 100 / 390, h: 20 / 600 },
  },
])("clips a draft view at the viewport $edge", ({ top, expected }) => {
  const page = pickingPage()
  page.hit = add(page.body, "target", {
    left: 10,
    top,
    width: 100,
    height: 40,
  })
  click(page)
  page.runFrame()
  page.runFrame()
  expect(page.drafts()).toMatchObject([{ view: expected }])
})

it("reports zero view fractions for a draft fully clipped by a scrolling ancestor", () => {
  const page = pickingPage()
  const panel = add(page.body, "panel")
  panel.computedStyle.overflowY = "auto"
  page.hit = add(panel, "target", {
    left: 10,
    top: 70,
    width: 100,
    height: 40,
  })
  click(page)
  page.runFrame()
  page.runFrame()
  expect(page.drafts()).toMatchObject([{ view: { x: 0, y: 0, w: 0, h: 0 } }])
})

it("measures the draft view and width at posting and keeps the click anchor", () => {
  const page = pickingPage()
  const target = add(page.body, "target")
  target.innerText = "At click"
  page.hit = target
  page.pointer("pointerdown")
  page.pointer("pointerup")
  page.runFrame()

  target.box = { left: 10, top: -10, width: 100, height: 40 }
  target.id = "renamed"
  target.innerText = "At post"
  page.hit = page.body
  page.scroll()
  Object.assign(window, { innerWidth: 400 })
  page.runFrame()

  expect(page.drafts()).toEqual([
    {
      desk: "draft",
      token,
      anchor: { selector: "#target", text: "At click" },
      width: 400,
      view: { x: 10 / 400, y: 0, w: 100 / 400, h: 30 / 600 },
      ...whole,
    },
  ])
})

it("posts only once when two animation frames precede the timer", () => {
  const page = pickingPage()
  click(page)
  page.runFrame()
  page.runFrame()
  expect(page.drafts()).toHaveLength(1)
  vi.advanceTimersByTime(markConfig.timing.draftMs)
  expect(page.drafts()).toHaveLength(1)
})

it.each([0, 1])("posts once at the draft deadline after %i animation frames", (frames) => {
  const page = pickingPage()
  click(page)
  const deadline = markConfig.timing.draftMs
  const before = Math.max(0, deadline - 1)
  if (before) vi.advanceTimersByTime(before)
  if (frames === 1) page.runFrame()
  expect(page.drafts()).toEqual([])
  vi.advanceTimersByTime(deadline - before)
  expect(page.drafts()).toHaveLength(1)
  page.runFrame()
  page.runFrame()
  expect(page.drafts()).toHaveLength(1)
})

it("restores the layer without posting if the viewport becomes zero width", () => {
  const page = pickingPage()
  const layer = page.html.children.find(
    (node) => node.tagName === "desk-marks-layer"
  )
  click(page)
  expect(layer?.style.opacity).toBe("0")
  Object.assign(window, { innerWidth: 0 })
  page.runFrame()
  page.runFrame()
  expect(page.drafts()).toEqual([])
  expect(layer?.style.opacity).toBe("")
})

it.each([undefined, "unknown"])(
  "uses blue for a missing or unknown colour %s",
  (color) => {
    const page = pageWithoutFrames()
    add(page.body, "target")
    frameMarks(anchorCore(), token, "https://desk.example")
    page.listeners.get("message")?.({
      source: page.parent,
      data: {
        desk: "marks",
        visible: true,
        draft: null,
        marks: [{ ...mark("#target", "m1"), color }],
      },
      isTrusted: true,
    })
    page.draw()
    expect(page.shadow.children[0]?.style.cssText).toContain(
      "oklch(0.546 0.245 262.881)"
    )
  }
)

it("matches the frame palette to the mark theme tokens", () => {
  const css = readFileSync(
    new URL("../../../docs/prototype/src/index.css", import.meta.url),
    "utf8"
  )
  const page = pageWithoutFrames()
  add(page.body, "target")
  frameMarks(anchorCore(), token, "https://desk.example")
  for (const color of ["red", "blue", "green", "yellow", "purple"] as const) {
    page.send({
      desk: "marks",
      visible: true,
      draft: null,
      marks: [{ ...mark("#target", "m1"), color }],
    })
    page.draw()
    const value = css.match(new RegExp(`--mark-${color}: ([^;]+);`))?.[1]
    const foreground = css.match(
      new RegExp(`--mark-${color}-foreground: ([^;]+);`)
    )?.[1]
    expect(value).toBeTruthy()
    expect(foreground).toBeTruthy()
    if (!value || !foreground)
      throw new Error(`missing mark color token for ${color}`)
    expect(page.shadow.children[0]?.style.cssText).toContain(`solid ${value}`)
    expect(page.shadow.children[0]?.children[0]?.style.cssText).toContain(
      `background:${value};color:${foreground};`
    )
  }
})
