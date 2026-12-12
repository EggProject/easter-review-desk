import { afterEach, expect, it, vi } from "vitest"
import { parseFrameMessage } from "@/lib/html-marks"
import { anchorCore } from "@/lib/mark-anchor"
import { frameMarks } from "./frame-marks"
import { pageWithoutFrames, StubNode } from "./frame-test-page"

const token = "0123456789abcdef0123456789abcdef"
const whole = { x: 0, y: 0, w: 1, h: 1 }
const capture = {
  desk: "capture",
  request: 2,
  selector: "body",
  ...whole,
} as const
const png = "data:image/png;base64,AAAA"

function pickingPage() {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), undefined, token)
  page.send({ desk: "mode", picking: true })
  return Object.assign(page, {
    drafts: () => page.posted.filter(({ desk }) => desk === "draft"),
  })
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
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it("posts a ready message the desk accepts", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), undefined, token)
  expect(parseFrameMessage(page.posted[0], token)).toEqual({ desk: "ready" })
})

it("posts a zero width status that the desk rejects", () => {
  const page = pageWithoutFrames()
  Object.assign(window, { innerWidth: 0 })
  frameMarks(anchorCore(), undefined, token)
  page.draw()
  const status = page.posted.at(-1)
  expect(status).toEqual({ desk: "status", token, width: 0, found: [] })
  expect(parseFrameMessage(status, token)).toBeUndefined()
})

it("reports which marks it found even when no animation frame comes", () => {
  const page = pageWithoutFrames()
  add(page.body, "summary")
  frameMarks(anchorCore(), undefined, token)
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
  frameMarks(anchorCore(), undefined, token)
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
  frameMarks(anchorCore(), undefined, token)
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
  expect(page.key("Enter").preventDefault).not.toHaveBeenCalled()
  expect(page.drafts()).toEqual([])
})

it("steps left right and up past nodes without a box", () => {
  const page = pickingPage()
  const panel = add(page.body, "panel", {
    left: 40,
    top: 20,
    width: 100,
    height: 40,
  })
  const group = add(panel, "group", null)
  add(group, "previous", { left: 10, top: 20, width: 10, height: 40 })
  add(group, "hidden-left", null)
  page.active = add(group, "start", {
    left: 20,
    top: 20,
    width: 10,
    height: 40,
  })
  add(group, "hidden-right", null)
  add(group, "next", { left: 30, top: 20, width: 10, height: 40 })

  page.key("ArrowLeft")
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("left:10px;")

  page.key("ArrowRight")
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("left:20px;")
  page.key("ArrowRight")
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("left:30px;")

  page.key("ArrowUp")
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("left:40px;")
})

it("reports the new width after a resize", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), undefined, token)
  page.draw()
  expect(page.posted.at(-1)).toMatchObject({ desk: "status", width: 390 })

  Object.assign(window, { innerWidth: 640 })
  page.listeners.get("resize")?.(undefined as never)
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
  expect(page.drafts()).toEqual([
    {
      desk: "draft",
      token,
      anchor: { selector: "body", text: "" },
      width: 390,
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
  expect(page.drafts()).toMatchObject([{ x: 0.05, y: 0.125, w: 0.5, h: 0.5 }])
})

it("marks the pointer outline after keyboard navigation", () => {
  const page = pageWithoutFrames()
  add(page.body, "first")
  page.hit = add(page.body, "hovered")
  frameMarks(anchorCore(), undefined, token)
  page.send({ desk: "mode", picking: true })
  page.key("ArrowDown")
  page.pointer("pointermove")
  page.key("Enter")
  expect(page.posted.at(-1)).toMatchObject({
    desk: "draft",
    anchor: { selector: "#hovered" },
  })
})

it("starts from the body after the outlined element is removed", () => {
  const page = pickingPage()
  add(page.body, "removed")
  page.key("ArrowDown")
  page.body.replaceChildren()
  page.key("Enter")
  expect(page.drafts()).toMatchObject([{ anchor: { selector: "body" } }])
  page.draw()
  expect(page.shadow.children).toHaveLength(0)
})

it("steps to the first child with a box", () => {
  const page = pageWithoutFrames()
  const panel = add(page.body, "panel")
  add(panel, "hidden", null)
  add(panel, "visible", { left: 10, top: 20, width: 43, height: 40 })
  page.active = panel
  frameMarks(anchorCore(), undefined, token)
  page.send({ desk: "mode", picking: true })
  page.key("ArrowDown")
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("width:43px")
})

it("steps from the pointer outline even when another element has focus", () => {
  const page = pageWithoutFrames()
  page.active = add(page.body, "focused")
  const panel = add(page.body, "panel")
  add(panel, "child")
  page.hit = panel
  frameMarks(anchorCore(), undefined, token)
  page.send({ desk: "mode", picking: true })
  page.pointer("pointermove")
  page.key("ArrowDown")
  page.key("Enter")
  expect(page.posted.at(-1)).toMatchObject({
    desk: "draft",
    anchor: { selector: "#child" },
  })
})

it("clips saved marks and the draft while reporting fully clipped marks as found", () => {
  const page = pageWithoutFrames()
  const panel = add(page.body, "panel")
  panel.computedStyle.overflowY = "auto"
  add(panel, "outside", { left: 120, top: 20, width: 100, height: 40 })
  add(panel, "partial", { left: 60, top: 20, width: 100, height: 40 })
  frameMarks(anchorCore(), undefined, token)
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
  frameMarks(anchorCore(), undefined, token)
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
    frameMarks(anchorCore(), undefined, token)
    page.send({
      desk: "marks",
      visible: true,
      draft: null,
      marks: [mark("#target", "m1")],
    })
    page.draw()
    expect(page.shadow.children[0]?.style.cssText).toContain(`width:${width}px`)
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
  frameMarks(anchorCore(), undefined, token)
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
  frameMarks(anchorCore(), undefined, token)
  page.send({
    desk: "marks",
    visible: true,
    draft: null,
    marks: [mark("#target", "m1")],
  })
  page.draw()
  expect(page.shadow.children[0]?.style.cssText).toContain("width:100px")
})

it("calls the library with the viewport options", async () => {
  const page = pageWithoutFrames()
  const toPng = vi.fn().mockResolvedValue({ src: png })
  frameMarks(anchorCore(), toPng, token)
  page.send(capture)
  await Promise.resolve()
  expect(toPng).toHaveBeenCalledExactlyOnceWith(page.html, {
    clip: "viewport",
    scale: 1,
    dpr: 1,
    embedFonts: false,
    exclude: ["script", "desk-marks-layer"],
    excludeMode: "remove",
  })
})

it("posts the viewport dimensions and image source", async () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), vi.fn().mockResolvedValue({ src: png }), token)
  page.send(capture)
  await Promise.resolve()
  expect(page.posted.at(-1)).toMatchObject({
    desk: "picture",
    src: png,
    width: 390,
    height: 600,
  })
})

it("accepts the maximum viewport dimensions", async () => {
  const page = pageWithoutFrames()
  page.html.clientWidth = 20000
  page.html.clientHeight = 20000
  frameMarks(anchorCore(), vi.fn().mockResolvedValue({ src: png }), token)
  page.send(capture)
  await Promise.resolve()
  expect(page.posted.at(-1)).toMatchObject({
    desk: "picture",
    width: 20000,
    height: 20000,
  })
})

it.each([
  {
    name: "fully in view",
    left: 30,
    expected: { x: 30 / 390, y: 20 / 600, w: 100 / 390, h: 40 / 600 },
  },
  {
    name: "partly outside the viewport",
    left: 350,
    expected: { x: 350 / 390, y: 20 / 600, w: 40 / 390, h: 40 / 600 },
  },
  {
    name: "outside the viewport",
    left: 400,
    expected: { x: 0, y: 0, w: 0, h: 0 },
  },
])("places a mark $name", async ({ left, expected }) => {
  const page = pageWithoutFrames()
  add(page.body, "target", { left, top: 20, width: 100, height: 40 })
  frameMarks(anchorCore(), vi.fn().mockResolvedValue({ src: png }), token)
  page.send({ ...capture, selector: "#target" })
  await Promise.resolve()
  expect(page.posted.at(-1)).toMatchObject({ desk: "picture", ...expected })
})

it.each([
  {
    name: "partly hidden",
    left: 60,
    expected: { x: 60 / 390, y: 20 / 600, w: 50 / 390, h: 40 / 600 },
  },
  { name: "fully hidden", left: 120, expected: { x: 0, y: 0, w: 0, h: 0 } },
])("places a mark $name by a scrolled ancestor", async ({ left, expected }) => {
  const page = pageWithoutFrames()
  const panel = add(page.body, "panel")
  panel.computedStyle.overflowY = "auto"
  add(panel, "target", { left, top: 20, width: 100, height: 40 })
  frameMarks(anchorCore(), vi.fn().mockResolvedValue({ src: png }), token)
  page.send({ ...capture, selector: "#target" })
  await Promise.resolve()
  expect(page.posted.at(-1)).toMatchObject({ desk: "picture", ...expected })
})

it.each(["clientWidth", "clientHeight"] as const)(
  "rejects invalid viewport %s",
  (dimension) => {
    for (const value of [0, 20001]) {
      const page = pageWithoutFrames()
      page.html[dimension] = value
      const toPng = vi.fn().mockResolvedValue({ src: png })
      frameMarks(anchorCore(), toPng, token)
      page.send(capture)
      expect(toPng).not.toHaveBeenCalled()
      expect(page.posted.at(-1)).toEqual({
        desk: "picture-failed",
        request: 2,
        token,
      })
    }
  }
)

it("accepts the exact data URL limit and rejects one more character", async () => {
  const page = pageWithoutFrames()
  const src = png.padEnd(6000000, "A")
  const toPng = vi
    .fn()
    .mockResolvedValueOnce({ src })
    .mockResolvedValueOnce({ src: src + "A" })
  frameMarks(anchorCore(), toPng, token)
  page.send(capture)
  await Promise.resolve()
  expect(page.posted.at(-1)).toMatchObject({ desk: "picture", src })
  page.send(capture)
  await Promise.resolve()
  expect(page.posted.at(-1)).toEqual({
    desk: "picture-failed",
    request: 2,
    token,
  })
})

it("rejects untrusted events and keeps the original parent", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), undefined, token)
  const other = { postMessage: vi.fn() }
  window.parent = other as unknown as Window
  page.listeners.get("message")?.({
    source: page.parent,
    data: { desk: "mode", picking: true },
    isTrusted: false,
  } as never)
  page.pointer("pointerdown")
  page.pointer("pointerup")
  expect(page.posted).toHaveLength(1)
  page.send({ desk: "mode", picking: true })
  page.pointer("pointerdown", { isTrusted: false })
  page.pointer("pointerup", { isTrusted: false })
  page.listeners.get("keydown")?.({ isTrusted: false } as never)
  expect(page.posted).toHaveLength(1)
  page.key("Escape")
  expect(page.posted.at(-1)).toEqual({ desk: "draft-cancel", token })
  expect(other.postMessage).not.toHaveBeenCalled()
  expect(
    page.posted.every(
      (message) => (message as unknown as { token: string }).token === token
    )
  ).toBe(true)
})

it("waits for parsing and rejects capture before the body exists", () => {
  const page = pageWithoutFrames()
  Object.assign(document, { readyState: "loading", body: null })
  frameMarks(anchorCore(), undefined, token)
  expect(page.posted).toEqual([])
  page.send(capture)
  expect(page.posted).toEqual([{ desk: "picture-failed", request: 2, token }])
  page.documentListeners.get("DOMContentLoaded")?.()
  expect(page.posted.at(-1)).toEqual({ desk: "ready", token })
})

it("sets and restores touch action in marking mode", () => {
  const page = pageWithoutFrames()
  page.html.style.touchAction = "pan-x"
  frameMarks(anchorCore(), undefined, token)
  page.send({ desk: "mode", picking: true })
  expect(page.html.style.touchAction).toBe("none")
  page.send({ desk: "mode", picking: false })
  expect(page.html.style.touchAction).toBe("pan-x")
})

it.each(["duplicate", "no box"])("does not draw a selector with %s", (kind) => {
  const page = pageWithoutFrames()
  add(page.body, "target", kind === "no box" ? null : undefined)
  if (kind === "duplicate") add(page.body, "target")
  frameMarks(anchorCore(), undefined, token)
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
  page.key("Enter")
  expect(page.drafts()).toMatchObject([
    { anchor: { text: ("first second " + "x".repeat(210)).slice(0, 200) } },
  ])
})

it("reports a rejected picture", async () => {
  const page = pageWithoutFrames()
  frameMarks(
    anchorCore(),
    vi.fn().mockRejectedValue(new Error("failed")),
    token
  )
  page.send(capture)
  await Promise.resolve()
  expect(page.posted.at(-1)).toEqual({
    desk: "picture-failed",
    request: 2,
    token,
  })
})

it("reports a picture failure for a missing element", () => {
  const page = pageWithoutFrames()
  const toPng = vi.fn().mockResolvedValue({ src: png })
  frameMarks(anchorCore(), toPng, token)
  page.send({ ...capture, selector: "#missing" })
  expect(toPng).not.toHaveBeenCalled()
  expect(page.posted.at(-1)).toEqual({
    desk: "picture-failed",
    request: 2,
    token,
  })
})

it("reports a picture failure without a picture library", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), undefined, token)
  page.send(capture)
  expect(page.posted.at(-1)).toEqual({
    desk: "picture-failed",
    request: 2,
    token,
  })
})

it.each(["keyup", "keypress"])(
  "swallows %s without posting a draft",
  (type) => {
    const page = pickingPage()
    expect(page.key("Enter", type).preventDefault).toHaveBeenCalledOnce()
    expect(page.drafts()).toEqual([])
  }
)

it.each(["ctrlKey", "altKey", "metaKey"] as const)(
  "leaves %s keys alone",
  (modifier) => {
    const page = pickingPage()
    expect(
      page.key("Enter", "keydown", { [modifier]: true }).preventDefault
    ).not.toHaveBeenCalled()
    expect(page.drafts()).toEqual([])
  }
)

it("draws selected borders and numbered badges", () => {
  const page = pageWithoutFrames()
  add(page.body, "target")
  frameMarks(anchorCore(), undefined, token)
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
  frameMarks(anchorCore(), undefined, token)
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
    frameMarks(anchorCore(), undefined, token)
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
  frameMarks(anchorCore(), undefined, token)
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
  frameMarks(anchorCore(), undefined, token)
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

it("cancels the timer after an animation frame draws", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), undefined, token)
  page.runFrame()
  const first = page.shadow.children
  page.draw()
  expect(page.shadow.children).toBe(first)
})

it("cancels the animation frame after the timer draws", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), undefined, token)
  page.draw()
  const first = page.shadow.children
  page.runFrame()
  expect(page.shadow.children).toBe(first)
})

it("requests only one frame while a redraw is pending", () => {
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), undefined, token)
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
    expect(page.drafts()).toMatchObject([{ anchor: { selector }, x, y, w, h }])
  }
)
