import { sessionLabels } from "../../../goldens/review-flows/labels.ts"
import { checkLabels } from "../shared/labels.ts"
import { scale } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { expect, type Locator, type Page } from "@playwright/test"
import { seedViewers, viewerUploads } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/uploads"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { footerButton } from "../../../goldens/review-flows/ordinary-viewers/viewers.ts"
import type { Rectangle } from "../shared/compare.ts"

export const badgeSelector = 'header.flex-wrap [data-slot="badge"]:nth-child(3)'
export const pictures = 'img[alt="Előtte"], img[alt="Utána"]'

export const selectedWidth = (page: Page) => page.getByRole("group", { name: "Szélesség" }).locator("[data-pressed]")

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

export async function settleEnlargement(page: Page) {
  await page.evaluate(async () => {
    const finite = () => document.getAnimations().filter(animation =>
      Number.isFinite(animation.effect?.getComputedTiming().endTime ?? Infinity) &&
      (animation.pending || animation.playState !== "finished"))
    for (let active = finite(); active.length; active = finite()) {
      await Promise.allSettled(active.map(animation => animation.finished))
    }
  })
  await settle(page)
}

export function columns(page: Page) {
  return page.locator(pictures).evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width))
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

const notification = "Értesítések engedélyezése"
const css = (box: Rectangle) => ({ x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale })

/** Transitions of the page have run to their end, so geometry and pixels are read from the settled state. */
const finished = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)).then(() => undefined))

export interface Fixtures {
  readonly page: Page
  readonly deskUrl: string
}

/** A deliberate defect the facts have to notice. */
export interface Fault {
  readonly name: string
  readonly apply: (page: Page) => Promise<void>
  readonly restore: (page: Page) => Promise<void>
}

interface Scene<Facts> {
  readonly filename: string
  readonly sample: string
  readonly sessions: Readonly<Record<string, string>>
  /** Resolves once the viewer shows what the scene starts from. */
  readonly ready: (page: Page) => Promise<void>
  /** The interaction the design image shows. */
  readonly act: (page: Page) => Promise<void>
  /** What the scene has to prove beyond the pixels, measured in the live page. */
  readonly facts: (page: Page) => Promise<Facts>
  readonly expected: NoInfer<Facts>
  readonly faults: readonly Fault[]
}

/** One viewer scene of the product: the shared route of every text and video scene. */
export async function flowScene<Facts extends object>({ page, deskUrl }: Fixtures, scene: Scene<Facts>) {
  const snapshot = await samples()
  const review = snapshot.reviews.find(({ id }) => id === scene.sample)
  if (!review) throw new Error(`Missing ${scene.sample} sample`)
  const ids = [review.sessionId]
  expect(ids).toEqual(Object.keys(scene.sessions))
  const uploads = await viewerUploads(snapshot.reviews)
  const saved = await seedViewers(deskUrl, uploads, snapshot.submissions)
  const id = saved.get(scene.sample)
  if (!id) throw new Error(`No saved ID for ${scene.sample}`)
  await openProduct(page, deskUrl, id)
  await scene.ready(page)
  await scene.act(page)
  await settle(page)
  await finished(page)
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  await expect(page.locator(badgeSelector)).toHaveText(ids, { useInnerText: true })
  await checkLabels(page.locator(badgeSelector), sessionLabels, scene.filename)
  expect(await footer(page, notification)).toEqual(css(footerButton))
  expect<object>(await scene.facts(page)).toEqual(scene.expected)

  // Each constructed fault changes what the facts read, and restoring it brings the facts back.
  for (const fault of scene.faults) {
    await fault.apply(page)
    await finished(page)
    expect<object>(await scene.facts(page), `${fault.name} changes facts`).not.toEqual(scene.expected)
    await fault.restore(page)
    await finished(page)
    expect<object>(await scene.facts(page), `${fault.name} restored`).toEqual(scene.expected)
  }
}
