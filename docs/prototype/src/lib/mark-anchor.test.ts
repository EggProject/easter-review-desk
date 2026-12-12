import { expect, it, vi } from "vitest"
import { anchorCore, type AnchorNode, type Box } from "./mark-anchor"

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

const { selectorFor, fractionsIn, rectIn, enclosing, step } = anchorCore()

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
  outside.children[1].id = row.id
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

it("allows one pixel of tolerance on each edge when looking for containment", () => {
  const { button, root } = tree()
  button.box = box
  const within = { left: 9, top: 19, width: 82, height: 42 }
  expect(enclosing(button, within, boxOf, root)).toBe(button)
  expect(enclosing(button, { ...within, width: 83 }, boxOf, root)).toBe(root)
})

it("returns the root when no box through the root contains the rectangle", () => {
  const { button, root, outside } = tree()
  const measure = vi.fn(boxOf)
  expect(enclosing(button, box, measure, root)).toBe(root)
  expect(enclosing(root, box, measure, root)).toBe(root)
  expect(measure).not.toHaveBeenCalledWith(outside)
})

it("steps up to the parent", () => {
  const { button, second, root } = tree()
  expect(step(button, "ArrowUp", root)).toBe(second)
})

it("steps down to the first child", () => {
  const { row, first, root } = tree()
  expect(step(row, "ArrowDown", root)).toBe(first)
  expect(step(root, "ArrowDown", root)).toBe(row)
})

it("steps left to the previous sibling", () => {
  const { second, label, root } = tree()
  expect(step(second, "ArrowLeft", root)).toBe(label)
})

it("steps right to the next sibling", () => {
  const { first, label, root } = tree()
  expect(step(first, "ArrowRight", root)).toBe(label)
})

it("keeps the element in place when the requested node is missing", () => {
  const { button, first, second, root } = tree()
  expect(step(button, "ArrowDown", root)).toBe(button)
  expect(step(first, "ArrowLeft", root)).toBe(first)
  expect(step(second, "ArrowRight", root)).toBe(second)
})

it("prevents upward and sideways navigation from the root", () => {
  const { root } = tree()
  expect(step(root, "ArrowUp", root)).toBe(root)
  expect(step(root, "ArrowLeft", root)).toBe(root)
  expect(step(root, "ArrowRight", root)).toBe(root)
})

it("can reconstruct the anchor functions from the exported function's source", () => {
  const reconstructed: ReturnType<typeof anchorCore> = new Function(
    "return (" + anchorCore.toString() + ")()"
  )()
  const { button, root } = tree()
  expect(reconstructed.selectorFor(button, root)).toBe(
    selectorFor(button, root)
  )
})
