import { matches, rendered } from "../../src/browser/rendered.ts"
import { options } from "./config.ts"
import { expect } from "@playwright/test"
import type { CDPSession, Frame, Locator, Page } from "@playwright/test"

export const tolerance = options.edgeTolerancePx

export function installSelectorLimits(page: Page, { minSelectorLength, maxSelectorLength }: typeof options) {
  return page.addInitScript((limits) => {
    const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, "attachShadow")
    const attach: unknown = descriptor?.value
    if (typeof attach !== "function") throw new Error("Missing attachShadow")
    Element.prototype.attachShadow = function (options) {
      const root: unknown = Reflect.apply(attach, this, [options])
      if (!(root instanceof ShadowRoot)) throw new Error("Missing shadow root")
      if (this.localName === "desk-marks-layer") {
        new MutationObserver(() => window.dispatchEvent(new Event("overlay-drawn")))
          .observe(root, { subtree: true, childList: true, attributes: true })
      }
      return root
    }
    if (window === window.top) Object.defineProperty(window, "selectorLimits", { value: Object.freeze(limits) })
  }, { minSelectorLength, maxSelectorLength })
}

export interface ServeLine {
  readonly url: string
  readonly token: string
}

export async function openMarkFrame(page: Page): Promise<{ frame: Frame; session: CDPSession }> {
  const frameElement = await page.locator("#keret").elementHandle()
  const frame = await frameElement.contentFrame()
  if (!frame) throw new Error("no content frame")
  // The host fetches srcdoc asynchronously, and the empty frame has no separate CDP target.
  await frame.waitForURL("about:srcdoc")
  const session = await page.context().newCDPSession(frame)
  return { frame, session }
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
  readonly badge: ElementRect | null
  readonly backendNodeId: number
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
}

function isElementRect(value: unknown): value is ElementRect {
  return typeof value === "object" && value !== null &&
    "left" in value && typeof value.left === "number" &&
    "top" in value && typeof value.top === "number" &&
    "width" in value && typeof value.width === "number" &&
    "height" in value && typeof value.height === "number"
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
        const measure = (node) => {
          const { left, top, width, height } = node.getBoundingClientRect()
          return { left, top, width, height }
        }
        const style = getComputedStyle(this)
        const badge = this.querySelector("span")
        return { rect: measure(this), dashed: style.borderTopStyle === "dashed",
          number: badge?.textContent ?? null, badge: badge ? measure(badge) : null }
      }`,
      returnByValue: true,
    })
    const value: unknown = result.result.value
    if (typeof value !== "object" || value === null ||
      !("rect" in value) || !isElementRect(value.rect) ||
      !("badge" in value) || (value.badge !== null && !isElementRect(value.badge)) ||
      !("dashed" in value) || !("number" in value) ||
      typeof value.dashed !== "boolean" ||
      (typeof value.number !== "string" && value.number !== null)) return null
    return { ...value.rect, backendNodeId, badge: value.badge, dashed: value.dashed, number: value.number }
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
  expect(await rendered(frame, async () => {
      const rect = await rectOf(frame, selector)
      const expected = clip === undefined ? rect : intersect(rect, await rectOf(frame, clip))
      if (expected === null) return false
      const numbers: Record<string, string> = { "#sor-20": "1", "#fejlec": "2", "#ragados": "3", "#kilogo": "4" }
      const number = numbers[selector]
      const boxes = (await drawnBoxes(session)).filter((box) => !box.dashed && box.number === number)
      return (await layerVisible(frame)) && boxes.some((box) => closeEdges(box, expected))
    }, matches(true)), `a rajzolt keret nem áll a következő elemre: ${selector}`).toBe(true)
}

export async function fixedBoxId(session: CDPSession): Promise<number> {
  const fixed = (await drawnBoxes(session)).find((box) => box.number === "2")
  if (!fixed) throw new Error("no fixed overlay")
  return fixed.backendNodeId
}

export async function expectRowClipped(frame: Frame, session: CDPSession, previousFixedBoxId: number): Promise<void> {
  expect(await rendered(frame, async () => {
      const boxes = await drawnBoxes(session)
      return boxes.some((box) => box.number === "2" && box.backendNodeId !== previousFixedBoxId) &&
        !boxes.some((box) => box.number === "1")
    }, matches(true)), "the fresh draw still contains the clipped row overlay or has not arrived").toBe(true)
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
    // Scroll after layout, when Chrome has applied anchoring for the reflowed row.
    return new Promise<void>((resolve) => {
      const resize = new ResizeObserver(() => {
        resize.disconnect()
        box.scrollTop = row.offsetTop - box.offsetTop - target
        resolve()
      })
      resize.observe(row)
    })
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

export async function expectRowInView(frame: Frame, note: string): Promise<void> {
  const stable = await frame.evaluate(async () => {
    const box = document.getElementById("doboz")
    const row = document.getElementById("sor-20")
    if (!(box instanceof HTMLElement) || !(row instanceof HTMLElement)) {
      throw new Error("no box or row")
    }
    const inView = () => {
      const boxRect = box.getBoundingClientRect()
      const rowRect = row.getBoundingClientRect()
      return rowRect.top >= boxRect.top && rowRect.bottom <= boxRect.bottom
    }
    // Position once and check both consecutive frames without moving the row again.
    box.scrollTop = row.offsetTop - box.offsetTop - 8
    await new Promise(requestAnimationFrame)
    const first = inView()
    await new Promise(requestAnimationFrame)
    return first && inView()
  })
  expect(stable, note).toBe(true)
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

export async function expectBadgesInFrame(frame: Frame, session: CDPSession): Promise<void> {
  // The fixed header is pinned to the frame corner, so its badge is clipped by design.
  const boxes = (await drawnBoxes(session)).filter((box) => !box.dashed && box.number !== "2")
  const viewport = await frame.evaluate(() => ({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }))
  expect(boxes.length).toBeGreaterThan(0)
  for (const box of boxes) {
    if (!box.badge) throw new Error("no badge on saved overlay")
    const visible = intersect(box.badge, viewport)
    expect(visible !== null && closeEdges(visible, box.badge), `badge ${box.number ?? ""} is clipped`).toBe(true)
  }
}
