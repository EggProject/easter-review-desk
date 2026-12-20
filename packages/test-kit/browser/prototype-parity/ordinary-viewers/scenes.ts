import { desktop, parity, scale } from "../config.ts"
import { expect, type Browser, type Locator, type Page } from "@playwright/test"
import { seedViewers, viewerUploads } from "../../../fixtures/prototype-parity/ordinary-viewers/uploads.ts"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { samples } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import { footerButton } from "../../../goldens/prototype-parity/ordinary-viewers/viewers.ts"
import { compareLabels, differences, pixels, type Rectangle } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels } from "../shared/reference.ts"

export const badgeSelector = 'header.flex-wrap [data-slot="badge"]:nth-child(3)'
export const pictures = 'img[alt="Előtte"], img[alt="Utána"]'

export const selectedWidth = (page: Page) => page.getByRole("group", { name: "Szélesség" }).locator("[data-pressed]")

export async function openPrototype(page: Page, sample: string) {
  await page.clock.setFixedTime(new Date(queue.clock))
  await page.goto(new URL(`../../../../../docs/artifact/site/proto/index.html?review=${sample}`, import.meta.url).href)
}

export async function openProduct(page: Page, url: string, id: string) {
  await page.clock.setFixedTime(new Date(queue.clock))
  await page.goto(`${url}/?review=${id}`)
}

export async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].filter((image) => image.currentSrc !== "").map((image) => image.decode()))
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
    })
  })
}

export function columns(page: Page) {
  return page.locator(pictures).evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width))
}

/** The prototype's separate issue titles are dropped and the session names become the full session IDs. */
export async function reflowViewer(page: Page, ids: readonly string[], issues: readonly { key: string; title: string }[]) {
  await page.evaluate(({ badgeSelector, ids, issues }) => {
    const badges = document.querySelectorAll(badgeSelector)
    if (badges.length !== ids.length) throw new Error("Missing session badge")
    badges.forEach((element, index) => { element.textContent = ids[index] ?? "" })
    for (const span of document.querySelectorAll('[data-sidebar="menu-button"] > span')) {
      const issue = issues.find(({ key, title }) => span.textContent === key + " " + title)
      if (issue) span.textContent = issue.key
    }
  }, { badgeSelector, ids, issues })
}

export async function readArtwork(images: Locator) {
  return images.evaluateAll((nodes) => Promise.all(nodes.map(async (node) => {
    if (!(node instanceof HTMLImageElement)) throw new Error("Expected an image")
    await node.decode()
    const response = await fetch(node.currentSrc)
    if (!response.ok) throw new Error("Missing viewer image")
    const bytes = new Uint8Array(await response.arrayBuffer())
    return { width: node.naturalWidth, height: node.naturalHeight, data: bytes.toBase64() }
  })))
}

export function boxes(images: Locator) {
  return images.evaluateAll((nodes) => nodes.map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  }))
}

/** The scroll container of the viewer is the nearest viewport above the pictures that has something to scroll. */
export async function scrollGeometry(page: Page) {
  return page.locator(pictures).first().evaluate((image) => {
    const rect = (element: Element | null | undefined) => {
      if (!element) return null
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x, y, width, height }
    }
    for (let node = image.parentElement; node; node = node.parentElement) {
      if (node.getAttribute("data-slot") !== "scroll-area-viewport" || node.scrollHeight <= node.clientHeight) continue
      const root = node.closest('[data-slot="scroll-area"]')
      const bar = root?.querySelector('[data-slot="scroll-area-scrollbar"]')
      const thumb = root?.querySelector('[data-slot="scroll-area-thumb"]')
      const { scrollHeight, clientHeight, scrollTop } = node
      return {
        scrollHeight, clientHeight, scrollTop, overflowY: getComputedStyle(node).overflowY,
        flagged: node.hasAttribute("data-has-overflow-y"), track: rect(bar), thumb: rect(thumb),
      }
    }
    throw new Error("No scrolling viewport above the pictures")
  })
}

export async function footer(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true })
  await expect(button).toBeVisible()
  return button.boundingBox()
}

const demo = "Új tétel érkezése (demó)"
const notification = "Értesítések engedélyezése"
const css = (box: Rectangle) => ({ x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale })

/** Transitions of the page have run to their end, so geometry and pixels are read from the settled state. */
const finished = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)).then(() => undefined))

export interface Fixtures {
  readonly page: Page
  readonly browser: Pick<Browser, "newPage">
  readonly deskUrl: string
}

/** A deliberate defect the comparison has to notice: pixels, the semantic facts, or both. */
export interface Fault {
  readonly name: string
  readonly apply: (page: Page) => Promise<void>
  readonly restore: (page: Page) => Promise<void>
  readonly changes: readonly ("pixels" | "facts")[]
}

interface Scene<Facts> {
  readonly filename: string
  readonly sample: string
  readonly sessions: Readonly<Record<string, string>>
  readonly rectangles: readonly Rectangle[]
  /** Resolves once the viewer shows what the scene starts from. */
  readonly ready: (page: Page) => Promise<void>
  /** The interaction the design image shows, run identically on the prototype and the product. */
  readonly act: (page: Page) => Promise<void>
  /** What the scene has to prove beyond the pixels, measured in the live page. */
  readonly facts: (page: Page) => Promise<Facts>
  readonly expected: NoInfer<Facts>
  readonly faults: readonly Fault[]
}

/** Compare one viewer scene of the product with the prototype: the shared route of every text and video scene. */
export async function parityScene<Facts extends object>({ page, browser, deskUrl }: Fixtures, scene: Scene<Facts>) {
  const masks = [footerButton]
  const snapshot = await samples()
  const review = snapshot.reviews.find(({ id }) => id === scene.sample)
  if (!review) throw new Error(`Missing ${scene.sample} sample`)
  const ids = [review.sessionId]
  expect(ids).toEqual(Object.keys(scene.sessions))
  const uploads = await viewerUploads(snapshot.reviews)
  const view = { viewport: queue.viewport, deviceScaleFactor: scale, colorScheme: queue.colorScheme } as const

  const start = async (target: Page, open: () => Promise<void>) => {
    await open()
    await scene.ready(target)
    await scene.act(target)
    await settle(target)
    await finished(target)
  }

  const reference = async () => {
    // The original prototype capture stays untouched.
    await start(page, () => openPrototype(page, scene.sample))
    expect(page.viewportSize()).toEqual(queue.viewport)
    expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
    const original = pixels(await capture(page, "ordinary-viewers", "reference", scene.filename))
    expect([original.width, original.height]).toEqual([desktop.width, desktop.height])
    const badges = page.locator(badgeSelector)
    const names = await labels(badges)
    expect(names.map(({ text }) => text)).toEqual(ids.map((id) => scene.sessions[id]))
    expect(await glyphBounds(page, badges, ids, original, names)).toEqual(scene.rectangles)
    expect(await footer(page, demo)).toEqual(css(footerButton))

    // The checking reference differs from the original only by the allowed substitutions.
    const probe = await browser.newPage(view)
    await start(probe, () => openPrototype(probe, scene.sample))
    expect(await labels(probe.locator(badgeSelector))).toEqual(names)
    await reflowViewer(probe, ids, snapshot.issues)
    const expected = await labels(probe.locator(badgeSelector))
    expect(expected.map(({ text }) => text)).toEqual(ids)
    const shot = () => probe.screenshot({ animations: parity.screenshot.animations }).then(pixels)
    const checking = await shot()
    expect<object>(await scene.facts(probe)).toEqual(scene.expected)

    for (const fault of scene.faults) {
      await fault.apply(probe)
      await finished(probe)
      if (fault.changes.includes("pixels")) {
        expect(differences(checking, await shot(), masks), `${fault.name} changes pixels`).toBeGreaterThan(0)
      }
      if (fault.changes.includes("facts")) {
        expect<object>(await scene.facts(probe), `${fault.name} changes facts`).not.toEqual(scene.expected)
      }
      await fault.restore(probe)
      await finished(probe)
      expect<object>(await scene.facts(probe), `${fault.name} restored`).toEqual(scene.expected)
    }
    expect(differences(checking, await shot(), masks), "restored reference").toBe(0)
    await probe.close()
    return { original, checking, expected }
  }

  const [saved, { original, checking, expected }] = await Promise.all([
    seedViewers(deskUrl, uploads, snapshot.submissions),
    reference(),
  ])
  const id = saved.get(scene.sample)
  if (!id) throw new Error(`No saved ID for ${scene.sample}`)
  await start(page, () => openProduct(page, deskUrl, id))
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  const actual = pixels(await capture(page, "ordinary-viewers", "result", scene.filename))
  const product = await labels(page.locator(badgeSelector))
  expect(product.map(({ text }) => text)).toEqual(ids)
  expect(compareLabels(expected, product)).toEqual([])
  expect(await footer(page, notification)).toEqual(css(footerButton))
  expect<object>(await scene.facts(page)).toEqual(scene.expected)
  const raw = differences(original, actual, [])
  const unexplained = differences(checking, actual, masks)
  console.log(scene.filename, JSON.stringify({ raw, unexplained, reflow: differences(original, checking, []) }))
  expect.soft(unexplained, "different pixels outside the footer button").toBe(0)
}
