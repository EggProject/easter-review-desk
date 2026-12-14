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
}

export interface CollapsedSidebar {
  gapWidth: number
  containerWidth: number
  containerClientWidth: number
  containerStyleWidth: string
}

function isThemeTokensRecord(value: Record<string, string>): value is ThemeTokens {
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
    if (!row.id.startsWith("inbox-row-")) throw new Error(`unexpected row id: ${row.id}`)
    return {
      id: row.id.slice("inbox-row-".length),
      title: title.textContent,
      question: question.textContent,
    }
  })
}

export async function readPreview(page: Page): Promise<PreviewText> {
  return page.evaluate(() => {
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
    const title = heading.textContent
    const questionText = question.textContent
    if (comment instanceof HTMLElement && commentText instanceof HTMLElement) {
      return { title, question: questionText, latestComment: commentText.textContent }
    }
    return { title, question: questionText, latestComment: "" }
  })
}

export async function readGroupLabels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const groups = [
      ...document.querySelectorAll('section[aria-label="Várakozók"] h2'),
    ]
    if (!groups.length) throw new Error("no group headings in the waiting list")
    return groups.map((group) => group.textContent)
  })
}

// The width settles with a CSS transition, and child transitions bubble, so only the
// container's own width transition ends the wait.
async function waitForSidebarWidth(page: Page): Promise<void> {
  await page.evaluate(() => {
    return new Promise<void>((resolve) => {
      const container = document.querySelector('[data-slot="sidebar-container"]')
      if (!(container instanceof HTMLElement)) throw new Error("no sidebar container")
      container.addEventListener("transitionend", (event) => {
        if (event.target === container && event.propertyName === "width") resolve()
      })
    })
  })
}

export async function collapseSidebar(page: Page): Promise<void> {
  await page.locator('header [data-sidebar="trigger"]').click()
  await page.waitForFunction(() => {
    const sidebar = document.querySelector('[data-slot="sidebar"]')
    return sidebar instanceof HTMLElement && sidebar.dataset.collapsible === "icon"
  })
  await waitForSidebarWidth(page)
}

export async function expandSidebar(page: Page): Promise<void> {
  await page.locator('header [data-sidebar="trigger"]').click()
  await page.waitForFunction(() => {
    const sidebar = document.querySelector('[data-slot="sidebar"]')
    return sidebar instanceof HTMLElement && sidebar.dataset.collapsible === ""
  })
  await waitForSidebarWidth(page)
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
  const text = await tooltip.textContent()
  if (text === null) throw new Error("the tooltip has no text")
  return text
}

export async function focusMenuButtonByKeyboard(page: Page): Promise<void> {
  // Tab keeps its sequential starting point after a blur, so the check tabs until it reaches
  // a menu button, wrapping around the end of the focus order like a keyboard user would.
  for (let tab = 0; tab < 40; tab++) {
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

export async function waitForSelection(page: Page, before: string): Promise<void> {
  await page.waitForFunction((previous: string) => {
    const row = document.querySelector('section[aria-label="Várakozók"] [aria-current="true"]')
    return row instanceof HTMLElement && row.id !== `inbox-row-${previous}`
  }, before)
}

export async function chooseTheme(page: Page, label: "Világos" | "Sötét" | "Rendszer"): Promise<void> {
  await page.getByRole("button", { name: label, exact: true }).click()
  const dark = label === "Sötét"
  await page.waitForFunction((expected: boolean) => {
    return document.documentElement.classList.contains("dark") === expected
  }, dark)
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
