import { rendered, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { flows, scale } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { expect, type Page } from "@playwright/test"

export interface FrameRead {
  readonly width: number
  readonly dpr: number
  readonly frameWidth: number
  readonly overflow: number
  readonly client: number
}

export interface NewTab {
  readonly title: string
  readonly text: string
}

export const widthControl = (page: Page) => page.locator('[aria-label="Nézet szélessége"] [data-slot="toggle-group-item"]')

export async function readFrames(page: Page): Promise<FrameRead[]> {
  const reads: FrameRead[] = []
  for (const handle of await page.locator("iframe").elementHandles()) {
    const content = await handle.contentFrame()
    if (!content) throw new Error("Missing HTML frame")
    const document = await content.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio }))
    const frame = await handle.evaluate((element) => {
      if (!(element instanceof HTMLElement)) throw new Error("Expected an iframe")
      const viewport = element.closest('[data-slot="scroll-area-viewport"]')
      return {
        frameWidth: element.getBoundingClientRect().width,
        overflow: viewport ? viewport.scrollWidth - viewport.clientWidth : -1,
        client: viewport?.clientWidth ?? -1,
      }
    })
    reads.push({ ...document, ...frame })
  }
  return reads
}

export function widthProblems(reads: readonly FrameRead[], expected: number | "fit", frames: number) {
  const problems = reads.length === frames ? [] : [`${String(reads.length)} frames, expected ${String(frames)}`]
  reads.forEach(({ width, dpr, frameWidth, overflow, client }, index) => {
    const at = `frame ${String(index)}`
    if (dpr !== scale) problems.push(`${at}: document DPR ${String(dpr)}`)
    if (Math.abs(width - frameWidth) >= flows.frameTolerance) problems.push(`${at}: document ${String(width)} in a ${String(frameWidth)} frame`)
    if (expected === "fit" ? overflow > 0 : Math.abs(frameWidth - expected) >= flows.frameTolerance || width !== expected) {
      problems.push(`${at}: width ${String(width)}, frame ${String(frameWidth)}, overflow ${String(overflow)} for ${String(expected)}`)
    }
    // The frame sits in a one pixel border on both sides: whatever does not fit the pane is scrolled sideways.
    if (expected === "fit" && Math.abs(frameWidth + 2 - client) >= flows.frameTolerance) {
      problems.push(`${at}: frame ${String(frameWidth)} does not fill its ${String(client)} px pane`)
    }
    const scrolled = Math.max(0, frameWidth + 2 - client)
    if (Math.abs(overflow - scrolled) >= flows.frameTolerance) problems.push(`${at}: scrolls ${String(overflow)} px sideways, expected ${String(scrolled)}`)
  })
  return problems
}

export async function frameText(page: Page, index: number) {
  const content = await page.locator("iframe").nth(index).elementHandle().then((handle) => handle.contentFrame())
  if (!content) throw new Error("Missing HTML frame")
  return content.locator("body").innerText()
}

export async function openNewTab(page: Page, index: number): Promise<NewTab> {
  const opened = page.context().waitForEvent("page")
  await page.getByRole("button", { name: /megnyitása új fülön$/ }).nth(index).click()
  const tab = await opened
  await tab.waitForLoadState()
  const result = { title: await tab.title(), text: await tab.locator("body").innerText() }
  await tab.close()
  return result
}

export function newTabProblems(tab: NewTab, title: string, text: string) {
  return [
    ...(tab.title === title ? [] : [`tab title ${tab.title}`]),
    ...(tab.text === text ? [] : ["tab text differs from the frame"]),
    ...(text.length > 0 ? [] : ["empty frame"]),
  ]
}

// The iframe box can resize before the embedded document receives the new width.
export async function settledFrames(page: Page, expected: number | "fit", frames: number) {
  let reads: FrameRead[] = []
  expect(await rendered(page, async () => {
    reads = await readFrames(page)
    return widthProblems(reads, expected, frames)
  }, sameValue([]))).toEqual([])
  return reads
}

export async function chooseWidth(page: Page, label: string, expected: number | "fit", frames: number) {
  await widthControl(page).filter({ hasText: new RegExp(`^${label}$`) }).click()
  await expect(widthControl(page).filter({ hasText: new RegExp(`^${label}$`) })).toHaveAttribute("aria-pressed", "true")
  return settledFrames(page, expected, frames)
}
