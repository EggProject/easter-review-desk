import { rendered } from "../../src/browser/rendered.ts"
import { suite } from "./config.ts"
import type { Locator, Page } from "@playwright/test"

// The shared shadcn theme token names both themes define. The suite reads their computed
// values on the product, the recorder on the prototype, and the two must agree.
export const themeTokenNames = [
  "--background",
  "--foreground",
  "--card",
  "--card-foreground",
  "--popover",
  "--popover-foreground",
  "--primary",
  "--primary-foreground",
  "--secondary",
  "--secondary-foreground",
  "--muted",
  "--muted-foreground",
  "--accent",
  "--accent-foreground",
  "--destructive",
  "--border",
  "--input",
  "--ring",
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--sidebar",
  "--sidebar-foreground",
  "--sidebar-primary",
  "--sidebar-primary-foreground",
  "--sidebar-accent",
  "--sidebar-accent-foreground",
  "--sidebar-border",
  "--sidebar-ring",
] as const

export type ThemeTokens = Record<(typeof themeTokenNames)[number], string>

export interface SelectedRow {
  id: string
  title: string
  question: string
}

export interface PreviewText {
  title: string
  question: string
  latestComment: string
  images: { width: number; height: number; hash: string }[]
}

export interface CollapsedSidebar {
  gapWidth: number
  containerWidth: number
  containerClientWidth: number
  containerStyleWidth: string
}

export function isThemeTokensRecord(value: Record<string, string>): value is ThemeTokens {
  return themeTokenNames.every((name) => value[name] !== undefined && value[name] !== "")
}

export async function readThemeTokens(page: Page): Promise<ThemeTokens> {
  const values = await page.evaluate((names: string[]) => {
    const styles = getComputedStyle(document.documentElement)
    const read: Record<string, string> = {}
    for (const name of names) {
      const value = styles.getPropertyValue(name)
      if (value.trim() === "") throw new Error(`empty computed token: ${name}`)
      read[name] = value.trim()
    }
    return read
  }, [...themeTokenNames])
  if (!isThemeTokensRecord(values)) throw new Error("the computed token set is incomplete")
  return values
}

export async function readSelectedRow(page: Page): Promise<SelectedRow> {
  return page.evaluate(() => {
    const row = document.querySelector('section[aria-label="Várakozók"] [aria-current="true"]')
    if (!(row instanceof HTMLElement)) throw new Error("no selected row in the waiting list")
    const title = row.querySelector('[data-slot="item-title"]')
    const question = row.querySelector('[data-slot="item-description"]')
    if (!(title instanceof HTMLElement) || !(question instanceof HTMLElement)) {
      throw new Error("the selected row has no title or question")
    }
    const visibility = { checkOpacity: true, checkVisibilityCSS: true }
    if (!title.checkVisibility(visibility) || !question.checkVisibility(visibility)) {
      throw new Error("the selected row title or question is hidden")
    }
    if (!row.id.startsWith("inbox-row-")) throw new Error(`unexpected row id: ${row.id}`)
    return {
      id: row.id.slice("inbox-row-".length),
      title: title.innerText,
      question: question.innerText,
    }
  })
}

export async function readPreview(page: Page): Promise<PreviewText> {
  return page.evaluate(async () => {
    const preview = document.querySelector('section[aria-label="Előnézet"]')
    if (!(preview instanceof HTMLElement)) throw new Error("no preview")
    const heading = preview.querySelector("h2")
    if (!(heading instanceof HTMLElement)) throw new Error("the preview has no heading")
    const header = heading.parentElement
    const content = header?.parentElement
    const question = content?.querySelector(":scope > p")
    const comment = preview.querySelector("h3")
    const commentText = comment?.nextElementSibling
    if (!(question instanceof HTMLElement)) throw new Error("the preview has no question")
    const visibility = { checkOpacity: true, checkVisibilityCSS: true }
    if (!heading.checkVisibility(visibility) || !question.checkVisibility(visibility)) {
      throw new Error("the preview title or question is hidden")
    }
    const title = heading.innerText
    const questionText = question.innerText
    const images = await Promise.all([...preview.querySelectorAll("img")].map(async (image) => {
      await image.decode()
      if (!image.checkVisibility(visibility)) throw new Error("a decoded preview image is hidden")
      const bytes = await (await fetch(image.currentSrc)).arrayBuffer()
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
        .map((byte) => byte.toString(16).padStart(2, "0")).join("")
      return { width: image.naturalWidth, height: image.naturalHeight, hash }
    }))
    if (comment instanceof HTMLElement && commentText instanceof HTMLElement) {
      if (!comment.checkVisibility(visibility) || !commentText.checkVisibility(visibility)) {
        throw new Error("the latest preview comment is hidden")
      }
      return { title, question: questionText, latestComment: commentText.innerText, images }
    }
    return { title, question: questionText, latestComment: "", images }
  })
}

export async function readGroupLabels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const groups = [...document.querySelectorAll<HTMLHeadingElement>('section[aria-label="Várakozók"] h2')]
    if (!groups.length) throw new Error("no group headings in the waiting list")
    return groups.map((group) => {
      if (!group.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
        throw new Error("a waiting-list group heading is hidden")
      }
      return group.innerText
    })
  })
}

async function waitForSidebarWidth(page: Page, collapsed: boolean): Promise<void> {
  await rendered(page, () => page.evaluate((expected: boolean) => {
    const sidebar = document.querySelector('[data-slot="sidebar"]')
    const container = document.querySelector('[data-slot="sidebar-container"]')
    if (!(sidebar instanceof HTMLElement) || !(container instanceof HTMLElement)) return false
    const width = expected ? 48 : 256
    return sidebar.dataset.collapsible === (expected ? "icon" : "") && container.getBoundingClientRect().width === width
  }, collapsed), Boolean)
}

export async function collapseSidebar(page: Page): Promise<void> {
  await page.locator('header [data-sidebar="trigger"]').click()
  await waitForSidebarWidth(page, true)
}

export async function expandSidebar(page: Page): Promise<void> {
  await page.locator('header [data-sidebar="trigger"]').click()
  await waitForSidebarWidth(page, false)
}

export async function readCollapsedSidebar(page: Page): Promise<CollapsedSidebar> {
  return page.evaluate(() => {
    const gap = document.querySelector('[data-slot="sidebar-gap"]')
    const container = document.querySelector('[data-slot="sidebar-container"]')
    if (!(gap instanceof HTMLElement) || !(container instanceof HTMLElement)) {
      throw new Error("no collapsed sidebar")
    }
    return {
      gapWidth: gap.getBoundingClientRect().width,
      containerWidth: container.getBoundingClientRect().width,
      containerClientWidth: container.clientWidth,
      containerStyleWidth: getComputedStyle(container).width,
    }
  })
}

export function menuButtons(page: Page): Locator {
  return page.locator('[data-sidebar="menu-button"]:visible')
}

export async function hoverTooltip(page: Page, button: Locator): Promise<string> {
  await button.hover()
  // A closed tooltip stays mounted, so only the open one is the one just shown.
  const tooltip = page.locator('[data-slot="tooltip-content"][data-open]')
  await tooltip.waitFor({ state: "visible" })
  return tooltip.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished))
    if (!(element instanceof HTMLElement) || !element.checkVisibility({ checkOpacity: true })) {
      throw new Error("the open tooltip is not painted")
    }
    return element.innerText
  })
}

export async function focusMenuButtonByKeyboard(page: Page): Promise<void> {
  // Tab keeps its sequential starting point after a blur, so the check tabs until it reaches
  // a menu button, wrapping around the end of the focus order like a keyboard user would.
  for (let tab = 0; tab < suite.focusTabs; tab++) {
    await page.keyboard.press("Tab")
    const focused = await page.evaluate(
      () => document.activeElement?.matches('[data-sidebar="menu-button"]') ?? false
    )
    if (focused) return
  }
  throw new Error("keyboard focus never reached a menu button")
}

export interface ViewportOverflow {
  selector: string
  scrollHeight: number
  clientHeight: number
  scrollTop: number
}

type Bounds = [x: number, y: number, width: number, height: number]

export interface ScrollGeometry {
  viewport: Bounds
  scrollbar: Bounds
  thumb: Bounds
  scrollHeight: number
  clientHeight: number
  scrollTop: number
}

export async function wheelQueue(page: Page, selector: string): Promise<void> {
  await page.evaluate(async () => { await document.fonts.ready })
  await page.mouse.move(500, 450)
  await page.mouse.wheel(0, 400)
  await rendered(page, () => page.evaluate((target) => {
    const viewport = document.querySelector(target)
    return viewport instanceof HTMLElement && viewport.scrollTop === 400
  }, selector), Boolean)
}

export async function readScrollGeometry(page: Page, selector: string): Promise<ScrollGeometry> {
  return page.evaluate((target: string) => {
    const viewport = document.querySelector(target)
    if (!(viewport instanceof HTMLElement)) throw new Error(`no scroll viewport: ${target}`)
    const area = viewport.closest('[data-slot="scroll-area"]')
    const scrollbar = area?.querySelector('[data-slot="scroll-area-scrollbar"]')
    const thumb = area?.querySelector('[data-slot="scroll-area-thumb"]')
    function bounds(element: Element | null | undefined): Bounds {
      if (!(element instanceof HTMLElement)) throw new Error("missing scroll element")
      const rect = element.getBoundingClientRect()
      return [rect.x, rect.y, rect.width, rect.height]
    }
    return {
      viewport: bounds(viewport),
      scrollbar: bounds(scrollbar),
      thumb: bounds(thumb),
      scrollHeight: viewport.scrollHeight,
      clientHeight: viewport.clientHeight,
      scrollTop: viewport.scrollTop,
    }
  }, selector)
}

export async function waitForSelection(page: Page, before: string): Promise<void> {
  await rendered(page, () => page.evaluate((previous: string) => {
    const row = document.querySelector('section[aria-label="Várakozók"] [aria-current="true"]')
    return row instanceof HTMLElement && row.id !== `inbox-row-${previous}`
  }, before), Boolean)
}

export async function chooseTheme(page: Page, label: "Világos" | "Sötét" | "Rendszer"): Promise<void> {
  await page.getByRole("button", { name: label, exact: true }).click()
  const dark = label === "Sötét"
  await rendered(page, () => page.evaluate((expected: boolean) => {
    return document.documentElement.classList.contains("dark") === expected
  }, dark), Boolean)
}

export async function readViewportOverflow(page: Page, selector: string): Promise<ViewportOverflow> {
  return page.evaluate((target: string) => {
    const viewport = document.querySelector(target)
    if (!(viewport instanceof HTMLElement)) throw new Error(`no scroll viewport: ${target}`)
    return {
      selector: target,
      scrollHeight: viewport.scrollHeight,
      clientHeight: viewport.clientHeight,
      scrollTop: viewport.scrollTop,
    }
  }, selector)
}
