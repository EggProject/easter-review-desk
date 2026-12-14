import { expect } from "@playwright/test"
import type { CDPSession, Frame, Locator, Page } from "@playwright/test"

export const tolerance = 0.03

export interface ServeLine {
  readonly url: string
  readonly token: string
}

export function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  const field = (name: string): unknown => entries.find(([key]) => key === name)?.[1]
  const url = field("url")
  const token = field("token")
  return (
    typeof url === "string" &&
    typeof token === "string" &&
    /^[0-9a-f]{32}$/.test(token)
  )
}

export interface ElementRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface DrawnBox extends ElementRect {
  readonly dashed: boolean
  readonly number: string | null
}

interface CdpNode {
  readonly nodeId: number
  readonly backendNodeId: number
  readonly nodeName: string
  readonly attributes?: string[]
  readonly children?: CdpNode[]
  readonly shadowRoots?: CdpNode[]
  readonly contentDocument?: CdpNode
}

export function edgeError(box: ElementRect, rect: ElementRect): number {
  return Math.max(
    Math.abs(box.left - rect.left),
    Math.abs(box.top - rect.top),
    Math.abs(box.left + box.width - (rect.left + rect.width)),
    Math.abs(box.top + box.height - (rect.top + rect.height)),
  )
}

export function closeEdges(box: ElementRect, rect: ElementRect): boolean {
  return edgeError(box, rect) <= tolerance
}

export function intersect(rect: ElementRect, clip: ElementRect): ElementRect | null {
  const left = Math.max(rect.left, clip.left)
  const top = Math.max(rect.top, clip.top)
  const right = Math.min(rect.left + rect.width, clip.left + clip.width)
  const bottom = Math.min(rect.top + rect.height, clip.top + clip.height)
  if (right <= left || bottom <= top) return null
  return { left, top, width: right - left, height: bottom - top }
}

function collectBoxes(node: CdpNode, into: number[]): void {
  if (node.nodeName === "DESK-MARKS-LAYER") {
    for (const root of node.shadowRoots ?? []) {
      for (const child of root.children ?? []) if (child.nodeName === "DIV") into.push(child.backendNodeId)
    }
  }
  for (const child of node.children ?? []) collectBoxes(child, into)
  if (node.contentDocument) collectBoxes(node.contentDocument, into)
}

export async function drawnBoxes(session: CDPSession): Promise<DrawnBox[]> {
  const tree = await session.send("DOM.getDocument", { depth: -1, pierce: true })
  const nodes: number[] = []
  collectBoxes(tree.root, nodes)
  const boxes = await Promise.all(nodes.map(async (backendNodeId) => {
    const { object } = await session.send("DOM.resolveNode", { backendNodeId })
    if (!object.objectId) return null
    const result = await session.send("Runtime.callFunctionOn", {
      objectId: object.objectId,
      functionDeclaration: `function() {
        const rect = this.getBoundingClientRect()
        const style = getComputedStyle(this)
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height,
          dashed: style.borderTopStyle === "dashed", number: this.querySelector("span")?.textContent ?? null }
      }`,
      returnByValue: true,
    })
    const value: unknown = result.result.value
    if (typeof value !== "object" || value === null || !("left" in value) ||
      !("top" in value) || !("width" in value) || !("height" in value) ||
      !("dashed" in value) || !("number" in value) ||
      typeof value.left !== "number" || typeof value.top !== "number" ||
      typeof value.width !== "number" || typeof value.height !== "number" ||
      typeof value.dashed !== "boolean" ||
      (typeof value.number !== "string" && value.number !== null)) return null
    return { left: value.left, top: value.top, width: value.width, height: value.height,
      dashed: value.dashed, number: value.number }
  }))
  return boxes.filter((box): box is DrawnBox => box !== null)
}

export function rectOf(frame: Frame, selector: string): Promise<ElementRect> {
  return frame.evaluate((target) => {
    const element = document.querySelector(target)
    if (!(element instanceof HTMLElement)) throw new Error(`no element: ${target}`)
    const rect = element.getBoundingClientRect()
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  }, selector)
}

export async function layerVisible(frame: Frame): Promise<boolean> {
  return frame.evaluate(() => {
    const layer = document.querySelector("desk-marks-layer")
    if (!(layer instanceof HTMLElement)) return false
    const style = getComputedStyle(layer)
    return style.opacity !== "0" && style.display !== "none" && style.visibility === "visible"
  })
}

export async function expectSolidBoxOn(
  frame: Frame,
  session: CDPSession,
  selector: string,
  clip?: string
): Promise<void> {
  await expect.poll(
    async () => {
      const rect = await rectOf(frame, selector)
      const expected = clip === undefined ? rect : intersect(rect, await rectOf(frame, clip))
      if (expected === null) return false
      const numbers: Record<string, string> = { "#sor-20": "1", "#fejlec": "2", "#ragados": "3", "#kilogo": "4" }
      const number = numbers[selector]
      const boxes = (await drawnBoxes(session)).filter((box) => !box.dashed && box.number === number)
      return (await layerVisible(frame)) && boxes.some((box) => closeEdges(box, expected))
    },
    { message: `a rajzolt keret nem áll a következő elemre: ${selector}` },
  ).toBe(true)
}

export async function expectNoSolidBoxOn(frame: Frame, session: CDPSession, selector: string): Promise<void> {
  await expect.poll(
    async () => {
      const rect = await rectOf(frame, selector)
      const boxes = (await drawnBoxes(session)).filter((box) => !box.dashed)
      return boxes.some((box) => closeEdges(box, rect))
    },
    { message: `a következő elemre rajzolt keret nem tűnt el: ${selector}` },
  ).toBe(false)
}

export function missingBadge(page: Page, note: string): Locator {
  return page.locator("#lista li", { hasText: note }).locator(".nem-latszik")
}

export function removeRow(frame: Frame): Promise<void> {
  return frame.evaluate(() => {
    const row = document.getElementById("sor-20")
    if (!(row instanceof HTMLElement)) throw new Error("no row")
    const stash = document.createElement("template")
    stash.id = "sor-tarolo"
    stash.content.appendChild(row)
    document.body.appendChild(stash)
  })
}

export function restoreRow(frame: Frame): Promise<void> {
  return frame.evaluate(() => {
    const stash = document.getElementById("sor-tarolo")
    if (!(stash instanceof HTMLTemplateElement)) throw new Error("no stash")
    const row = stash.content.firstElementChild
    if (!(row instanceof HTMLElement)) throw new Error("no stashed row")
    const next = document.getElementById("sor-21")
    const holder = document.getElementById("doboz")
    if (next instanceof HTMLElement) next.before(row)
    else if (holder instanceof HTMLElement) holder.appendChild(row)
    else throw new Error("no holder")
    stash.remove()
  })
}

export function recentreRow(frame: Frame, offset: number): Promise<void> {
  return frame.evaluate((target) => {
    const box = document.getElementById("doboz")
    const row = document.getElementById("sor-20")
    if (!(box instanceof HTMLElement) || !(row instanceof HTMLElement)) {
      throw new Error("no box or row")
    }
    box.scrollTop = row.offsetTop - box.offsetTop - target
  }, offset)
}

export function scrollRowClearOfBar(frame: Frame, margin: number): Promise<void> {
  return frame.evaluate((gap) => {
    const box = document.getElementById("doboz")
    const row = document.getElementById("sor-20")
    const sticky = document.getElementById("ragados")
    if (!(box instanceof HTMLElement) || !(row instanceof HTMLElement) || !(sticky instanceof HTMLElement)) {
      throw new Error("no box, row or sticky bar")
    }
    const boxTop = box.getBoundingClientRect().top
    const belowBar = sticky.getBoundingClientRect().bottom - boxTop + gap
    box.scrollTop += row.getBoundingClientRect().top - boxTop - belowBar
  }, margin)
}

export function recentreRowInView(frame: Frame): Promise<boolean> {
  return frame.evaluate(() => {
    const box = document.getElementById("doboz")
    const row = document.getElementById("sor-20")
    if (!(box instanceof HTMLElement) || !(row instanceof HTMLElement)) {
      throw new Error("no box or row")
    }
    // a settled layout fires no event on its own, so the recentre always moves the scrollbar to keep the redraw of the engine coming
    box.scrollTop = row.offsetTop - box.offsetTop - 9
    box.scrollTop = row.offsetTop - box.offsetTop - 8
    const boxRect = box.getBoundingClientRect()
    const rowRect = row.getBoundingClientRect()
    return rowRect.top >= boxRect.top && rowRect.bottom <= boxRect.bottom
  })
}

export async function expectRowInView(frame: Frame, note: string): Promise<void> {
  // the reflow of a zoom lands in stages, so the row counts as in view only once it stays there across consecutive reads
  let stable = 0
  await expect
    .poll(async () => {
      const inView = await recentreRowInView(frame)
      stable = inView ? stable + 1 : 0
      return stable >= 2
    }, { message: note })
    .toBe(true)
}

interface RowGeometry {
  readonly row: ElementRect
  readonly sticky: ElementRect
  readonly header: ElementRect
  readonly box: ElementRect
}

export async function expectRowClearOfBar(frame: Frame): Promise<void> {
  const seen: RowGeometry = await frame.evaluate(() => {
    const box = document.getElementById("doboz")
    const row = document.getElementById("sor-20")
    const sticky = document.getElementById("ragados")
    const header = document.getElementById("fejlec")
    if (
      !(box instanceof HTMLElement) ||
      !(row instanceof HTMLElement) ||
      !(sticky instanceof HTMLElement) ||
      !(header instanceof HTMLElement)
    ) {
      throw new Error("no box, row, sticky bar or header")
    }
    const rect = (element: HTMLElement) => {
      const seen = element.getBoundingClientRect()
      return { left: seen.left, top: seen.top, width: seen.width, height: seen.height }
    }
    return { row: rect(row), sticky: rect(sticky), header: rect(header), box: rect(box) }
  })
  expect(seen.row.top).toBeGreaterThan(seen.sticky.top + seen.sticky.height)
  expect(seen.row.top).toBeGreaterThan(seen.header.top + seen.header.height)
  expect(seen.row.top).toBeGreaterThanOrEqual(seen.box.top)
  expect(seen.row.top + seen.row.height).toBeLessThanOrEqual(seen.box.top + seen.box.height)
}

interface CardBounds {
  readonly frame: ElementRect
  readonly card: ElementRect
}

export async function expectFrameInCard(page: Page): Promise<void> {
  const seen: CardBounds = await page.evaluate(() => {
    const frame = document.getElementById("keret")
    const card = document.querySelector('section[aria-label="A jelölt oldal"]')
    if (!(frame instanceof HTMLElement) || !(card instanceof HTMLElement)) {
      throw new Error("no frame or card")
    }
    const rect = (element: HTMLElement) => {
      const seen = element.getBoundingClientRect()
      return { left: seen.left, top: seen.top, width: seen.width, height: seen.height }
    }
    return { frame: rect(frame), card: rect(card) }
  })
  expect(seen.frame.left).toBeGreaterThanOrEqual(seen.card.left)
  expect(seen.frame.left + seen.frame.width).toBeLessThanOrEqual(seen.card.left + seen.card.width)
  expect(seen.frame.top).toBeGreaterThanOrEqual(seen.card.top)
  expect(seen.frame.top + seen.frame.height).toBeLessThanOrEqual(seen.card.top + seen.card.height)
}

export async function expectBadgesInFrame(frame: Frame, session: CDPSession, pinned: string): Promise<void> {
  // every number badge reaches 12 px left and above the top-left corner of its box, and the box of a position fixed header sits pinned on the frame corner, so its badge is cut by the frame in every picture
  const fixed = await rectOf(frame, pinned)
  const boxes = (await drawnBoxes(session)).filter((box) => !box.dashed && !closeEdges(box, fixed))
  expect(boxes.length).toBeGreaterThan(0)
  for (const box of boxes) {
    expect(box.left).toBeGreaterThanOrEqual(12)
    expect(box.top).toBeGreaterThanOrEqual(12)
  }
}
