import { markConfig } from "@easter-review-desk/mark-target/config"
import { runInNewContext } from "node:vm"
import { afterEach, expect, it, vi } from "vitest"
import { anchorCore, type AnchorNode, type Box } from "@easter-review-desk/mark-anchor/anchor"
import { frameMarks } from "@easter-review-desk/mark-target/frame-marks"
import { pageMarks, type PickedDraft } from "@easter-review-desk/mark-target/page-marks"
import { pageWithoutFrames, StubNode } from "./frame-test-page.ts"

interface Node extends AnchorNode {
  parentElement: Node | null
  children: Node[]
  box: Box
}

function node(tagName: string, id = "", children: Node[] = []): Node {
  const element: Node = {
    tagName,
    id,
    children,
    parentElement: null,
    box: { left: 0, top: 0, width: 0, height: 0 },
  }
  for (const child of children) child.parentElement = element
  return element
}

function tree() {
  const button = node("BUTTON")
  const second = node("DIV", "bad:id", [button])
  const first = node("DIV")
  const label = node("SPAN")
  const row = node("LI", "row-mug", [first, label, second])
  const root = node("BODY", "root-id", [row])
  const outside = node("HTML", "", [root, node("HEAD")])
  return { button, second, first, label, row, root, outside }
}

const { selectorFor, fractionsIn, rectIn, enclosing } = anchorCore()

it("ends the selector at the requested root and uses its tag even with an ID", () => {
  const { root, row } = tree()
  row.id = ""
  expect(selectorFor(row, root)).toBe("body > li:nth-of-type(1)")
  expect(selectorFor(root, root)).toBe("body")
})

it("ends the walk at a valid ID and appends lower-case indexed descendants", () => {
  const { root, button, row } = tree()
  row.id = "R_mug-2"
  expect(selectorFor(button, root)).toBe(
    "#R_mug-2 > div:nth-of-type(2) > button:nth-of-type(1)"
  )
})

it("uses different indexed paths for the same ID in separate branches", () => {
  const first = node("DIV", "shared")
  const second = node("DIV", "shared")
  const root = node("BODY", "", [first, node("SECTION", "", [second])])

  expect(selectorFor(first, root)).toBe("body > div:nth-of-type(1)")
  expect(selectorFor(second, root)).toBe(
    "body > section:nth-of-type(1) > div:nth-of-type(1)"
  )
})

it("uses the bare ID for a uniquely identified element", () => {
  const { root, row } = tree()
  expect(selectorFor(row, root)).toBe("#row-mug")
})

it("uses an indexed path when an element shares the root's ID", () => {
  const { root, row } = tree()
  row.id = root.id
  expect(selectorFor(row, root)).toBe("body > li:nth-of-type(1)")
})

it("uses an indexed path when an element outside the root has the same ID", () => {
  const { root, row, outside } = tree()
  const head = outside.children[1]
  if (!head) throw new Error("expected head element")
  head.id = row.id
  expect(selectorFor(row, root)).toBe("body > li:nth-of-type(1)")
})

it("counts only earlier siblings with the same tag for nodes without valid IDs", () => {
  const { root, second, label } = tree()
  expect(selectorFor(second, root)).toBe("#row-mug > div:nth-of-type(2)")
  expect(selectorFor(label, root)).toBe("#row-mug > span:nth-of-type(1)")
})

it("uses index one for a selector node without a parent", () => {
  expect(selectorFor(node("DIV"), node("BODY"))).toBe("div:nth-of-type(1)")
})

const box = { left: 10, top: 20, width: 80, height: 40 }

it("intersects overlapping boxes and drops boxes that have no area in common", () => {
  const { intersect } = anchorCore()
  expect(intersect(box, { left: 50, top: 10, width: 80, height: 30 })).toEqual({
    left: 50,
    top: 20,
    width: 40,
    height: 20,
  })
  expect(intersect(box, { ...box, left: 90 })).toBeNull()
  expect(intersect(box, { ...box, top: 61 })).toBeNull()
})

it("converts offsets and dimensions relative to the box", () => {
  expect(
    fractionsIn({ left: 30, top: 40, width: 40, height: 10 }, box)
  ).toEqual({
    x: 0.25,
    y: 0.5,
    w: 0.5,
    h: 0.25,
  })
})

it("clips each rectangle edge to the box", () => {
  expect(
    fractionsIn({ left: 0, top: 30, width: 100, height: 60 }, box)
  ).toEqual({
    x: 0,
    y: 0.25,
    w: 1,
    h: 0.75,
  })
  expect(fractionsIn({ left: 100, top: 0, width: 10, height: 5 }, box)).toEqual(
    {
      x: 1,
      y: 0,
      w: 0,
      h: 0,
    }
  )
})

it("returns the entire box for zero width or zero height", () => {
  const whole = { x: 0, y: 0, w: 1, h: 1 }
  expect(fractionsIn(box, { ...box, width: 0 })).toEqual(whole)
  expect(fractionsIn(box, { ...box, height: 0 })).toEqual(whole)
})

it("converts fractions back to a positioned rectangle", () => {
  const rect = { left: 30, top: 40, width: 40, height: 10 }
  expect(rectIn(fractionsIn(rect, box), box)).toEqual(rect)
})

const boxOf = (element: Node) => element.box

it("uses the starting element when its box encloses the rectangle", () => {
  const { button, root } = tree()
  button.box = box
  expect(enclosing(button, box, boxOf, root)).toBe(button)
})

it("uses the first enclosing ancestor when the starting box is too small", () => {
  const { button, second, row, root } = tree()
  row.box = box
  second.box = box
  const result: Node = enclosing(button, box, boxOf, root)
  expect(result).toBe(second)
})

it("allows the configured tolerance on each edge when looking for containment", () => {
  const { button, root } = tree()
  button.box = box
  const delta = markConfig.geometry.edgeTolerancePx
  const within = { left: box.left - delta, top: box.top - delta, width: box.width + 2 * delta, height: box.height + 2 * delta }
  expect(enclosing(button, within, boxOf, root)).toBe(button)
  for (const outside of [
    { ...within, left: within.left - 1 },
    { ...within, top: within.top - 1 },
    { ...within, width: within.width + 1 },
    { ...within, height: within.height + 1 },
  ]) expect(enclosing(button, outside, boxOf, root)).toBe(root)
})

it("returns the root when no box through the root contains the rectangle", () => {
  const { button, root, outside } = tree()
  const measure = vi.fn(boxOf)
  expect(enclosing(button, box, measure, root)).toBe(root)
  expect(enclosing(root, box, measure, root)).toBe(root)
  expect(measure).not.toHaveBeenCalledWith(outside)
})

export function isReconstructedCore(
  value: unknown
): value is { selectorFor: ReturnType<typeof anchorCore>["selectorFor"] } {
  return (
    typeof value === "object" &&
    value !== null &&
    "selectorFor" in value &&
    typeof value.selectorFor === "function"
  )
}

it("can reconstruct the anchor functions from the exported function's source", () => {
  const reconstructed: unknown = runInNewContext(
    "(" + anchorCore.toString() + ")()"
  )
  if (!isReconstructedCore(reconstructed))
    throw new Error("expected reconstructed anchorCore")
  const { button, root } = tree()
  expect(reconstructed.selectorFor(button, root)).toBe(
    selectorFor(button, root)
  )
})

it("requires a callable reconstructed selector", () => {
  for (const value of [undefined, null, 0, {}, { selectorFor: true }]) expect(isReconstructedCore(value)).toBe(false)
  expect(isReconstructedCore({ selectorFor: vi.fn() })).toBe(true)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it.each(["frame", "live"])("restores a green area on the same resized target after a %s reload", (client) => {
  const page = pageWithoutFrames()
  page.hit = page.body.appendChild(new StubNode("BUTTON", box))
  page.hit.id = "basket"
  const drafts: PickedDraft[] = []
  if (client === "frame") {
    frameMarks(anchorCore(), "token", "https://desk.example")
    page.send({ desk: "mode", picking: true })
  } else {
    const marks = pageMarks(anchorCore(), { onDraft: draft => { drafts.push(draft) } })
    marks.setPicking(true)
  }

  page.pointer("pointerdown", { clientX: 30, clientY: 30 })
  page.pointer("pointerup", { clientX: 70, clientY: 50 })
  page.runFrame()
  page.present()
  const posted = page.posted.find(message => message.desk === "draft")
  const draft = drafts[0]
  const picked = posted ?? (draft && { ...draft.fractions, anchor: draft.anchor, view: draft.view })
  if (!picked) throw new Error("Missing area draft")
  const { x, y, w, h, anchor, view } = picked
  expect({ x, y, w, h, selector: anchor.selector }).toEqual({
    x: 0.25, y: 0.25, w: 0.5, h: 0.5, selector: "#basket",
  })
  expect(view).toEqual({ x: 30 / 390, y: 30 / 600, w: 40 / 390, h: 20 / 600 })
  const saved = { id: "area", selector: anchor.selector, x, y, w, h, n: 7, selected: true, color: "green" as const }
  const reloaded = pageWithoutFrames()
  const item = reloaded.body.appendChild(new StubNode("BUTTON", { left: 80, top: 40, width: 160, height: 80 }))
  item.id = "basket"
  const state = { visible: true, marks: [saved], draft: null }
  if (client === "frame") {
    frameMarks(anchorCore(), "next", "https://desk.example")
    reloaded.send({ desk: "marks", ...state })
  } else {
    pageMarks(anchorCore(), { onDraft: vi.fn() }).setMarks(state)
  }
  reloaded.runFrame()
  expect(reloaded.shadow.children).toHaveLength(1)
  const outline = reloaded.shadow.children[0]
  expect(outline?.style.cssText).toContain("left:120px;top:60px;width:80px;height:40px;")
  expect(outline?.style.cssText).toContain("border:3px solid " + markConfig.palette.green.value)
  expect(outline?.children[0]?.textContent).toBe("7")
  expect(outline?.children[0]?.style.cssText).toContain("background:" + markConfig.palette.green.value)
  reloaded.body.appendChild(new StubNode("BUTTON")).id = "basket"
  reloaded.mutate()
  reloaded.runFrame()
  expect(reloaded.shadow.children).toHaveLength(0)
})
