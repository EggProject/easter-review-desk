import { markConfig } from "../src/config.ts"
import { afterEach, expect, it, vi } from "vitest"
import { anchorCore } from "../src/anchor.ts"
import {
  pageMarks,
  type PageMarksOptions,
  type PickedDraft,
} from "../src/page-marks.ts"
import { pageWithoutFrames, StubNode } from "./frame-test-page.ts"

const whole = { x: 0, y: 0, w: 1, h: 1 }

function add(parent: StubNode, id: string, box?: StubNode["box"]) {
  const node = new StubNode("DIV", box)
  node.id = id
  return parent.appendChild(node)
}

function enginePage(options: Partial<PageMarksOptions> = {}) {
  const page = pageWithoutFrames()
  const drafts: PickedDraft[] = []
  const statuses: Array<{ width: number; found: string[] }> = []
  let cancels = 0
  const marks = pageMarks(anchorCore(), {
    onDraft(draft) {
      drafts.push(draft)
    },
    onStatus(status) {
      statuses.push(status)
    },
    onCancel() {
      cancels += 1
    },
    ...options,
  })
  return Object.assign(page, {
    marks,
    drafts,
    statuses,
    cancels: () => cancels,
  })
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it("draws a saved mark and reports status without the frame protocol", () => {
  const page = enginePage()
  expect(page.attachShadow).toHaveBeenCalledWith({ mode: "closed" })
  expect(page.html.children.at(-1)?.style.cssText).toContain("z-index:2147483647")
  add(page.body, "target")
  page.marks.setMarks({
    visible: true,
    draft: null,
    marks: [{ id: "m1", n: 1, selector: "#target", selected: false, ...whole }],
  })
  page.draw()

  expect(page.statuses).toEqual([{ width: 390, found: ["m1"] }])
  expect(page.shadow.children[0]?.style.cssText).toContain(
    "left:10px;top:20px;width:100px;height:40px;"
  )
  expect(page.posted).toEqual([])
})

it("picks an element on a click and publishes it after two frames", () => {
  const page = enginePage()
  const target = add(page.body, "target")
  page.hit = target
  page.marks.setPicking(true)
  page.pointer("pointerdown")
  page.pointer("pointerup")
  expect(page.drafts).toEqual([])
  page.runFrame()
  expect(page.drafts).toEqual([])
  page.runFrame()

  expect(page.drafts).toEqual([
    {
      kind: "element",
      anchor: { selector: "#target", text: "" },
      fractions: whole,
      view: { x: 10 / 390, y: 20 / 600, w: 100 / 390, h: 40 / 600 },
      width: 390,
    },
  ])
})

const dragDistance = Math.max(1, markConfig.geometry.dragPx)
it.each([
  { end: { x: 24, y: 33 }, kind: "element" },
  { end: { x: 20 + dragDistance - 1, y: 30 }, kind: "element" },
  { end: { x: 20 + dragDistance, y: 30 }, kind: "area" },
])("turns a pointer move to $end into a $kind", ({ end, kind }) => {
  const page = enginePage()
  page.body.box = { left: 0, top: 0, width: 160, height: 80 }
  page.hit = add(page.body, "child", {
    left: 10,
    top: 20,
    width: 110,
    height: 40,
  })
  page.marks.setPicking(true)
  page.pointer("pointerdown", { clientX: 20, clientY: 30 })
  page.pointer("pointerup", { clientX: end.x, clientY: end.y })
  page.runFrame()
  page.runFrame()

  const draft = page.drafts[0]
  expect(draft?.kind).toBe(kind)
  if (kind === "element") {
    expect(draft?.fractions).toEqual(whole)
    return
  }
  expect(draft?.fractions).toMatchObject({ x: 10 / 110, y: 0.25, h: 0 })
  expect(draft?.fractions.w).toBeCloseTo(dragDistance / 110)
})

it("normalizes and truncates the text of the picked element", () => {
  const page = enginePage()
  const target = add(page.body, "target")
  target.innerText = "first \n  second " + "x".repeat(210)
  page.hit = target
  page.marks.setPicking(true)
  page.pointer("pointerdown")
  page.pointer("pointerup")
  page.runFrame()
  page.runFrame()

  expect(page.drafts).toMatchObject([
    { anchor: { text: ("first second " + "x".repeat(210)).slice(0, 200) } },
  ])
})

it("holds picking input while a live draft waits and resumes on the next marks state", () => {
  const page = enginePage({ holdInputWhileDraft: true })
  const target = add(page.body, "target")
  page.hit = target
  page.marks.setPicking(true)
  page.pointer("pointerdown")
  page.pointer("pointerup")
  const waiting = page.pointer("pointerdown")
  expect(waiting.preventDefault).toHaveBeenCalledOnce()
  expect(page.html.setPointerCapture.mock.calls).toEqual([[1]])

  page.runFrame()
  page.runFrame()
  expect(page.drafts).toHaveLength(1)
  const layer = page.html.children.find(
    (node) => node.tagName === "desk-marks-layer"
  )
  expect(layer?.style.opacity).toBe("0")

  page.marks.setMarks({ visible: true, marks: [], draft: null })
  expect(layer?.style.opacity).toBe("")
  expect(page.pointer("pointerdown").preventDefault).toHaveBeenCalledOnce()
})

it("cancels once on Escape and leaves other keys to the page", () => {
  const page = enginePage()
  page.marks.setPicking(true)
  for (const type of ["keydown", "keypress", "keyup"])
    expect(page.key("Escape", type).preventDefault).toHaveBeenCalledOnce()
  expect(page.cancels()).toBe(1)
  expect(page.key("Enter").preventDefault).not.toHaveBeenCalled()
  expect(
    page.key("Escape", "keydown", { ctrlKey: true }).preventDefault
  ).not.toHaveBeenCalled()
})

it("skips a duplicate selector, the own layer and a missing element", () => {
  const page = enginePage()
  add(page.body, "double")
  add(page.body, "double")
  page.marks.setMarks({
    visible: true,
    draft: null,
    marks: [
      { id: "duplicate", n: 1, selector: "#double", selected: false, ...whole },
      {
        id: "layer",
        n: 2,
        selector: "desk-marks-layer",
        selected: false,
        ...whole,
      },
      { id: "missing", n: 3, selector: "#missing", selected: false, ...whole },
    ],
  })
  expect(() => page.draw()).not.toThrow()
  expect(page.statuses.at(-1)).toEqual({ width: 390, found: [] })
  expect(page.shadow.children).toHaveLength(0)
})
