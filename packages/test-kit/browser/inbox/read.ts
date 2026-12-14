import type { Page } from "@playwright/test"

export const LIST_SELECTOR = 'section[aria-label="Várakozók"]'
export const PREVIEW_SELECTOR = 'section[aria-label="Előnézet"]'

export interface RowImage {
  readonly src: string
  readonly alt: string
  readonly naturalWidth: number
  readonly visible: boolean
}

export interface RowFacts {
  readonly title: string
  readonly question: string
  readonly badges: readonly string[]
  readonly images: readonly RowImage[]
  readonly selected: boolean
}

export interface PreviewImage {
  readonly src: string
  readonly alt: string
  readonly naturalWidth: number
  readonly visible: boolean
}

export interface PreviewOption {
  readonly label: string
  readonly description: string
  readonly recommended: boolean
}

export interface PreviewComment {
  readonly text: string
  readonly waiting: string
}

export interface OpenButtonFacts {
  readonly slot: string | null
  readonly visible: boolean
  readonly filled: boolean
  readonly hasKbd: boolean
  readonly kbdSlot: string | null
  readonly kbdTag: string
  readonly kbdVisible: boolean
  readonly arrowText: string
  readonly arrowVisible: boolean
  readonly enterText: string
  readonly enterClass: string
}

export interface PreviewFacts {
  readonly title: string
  readonly question: string
  readonly badges: readonly string[]
  readonly issueFilterLabel: string | null
  readonly sessionFilterLabel: string | null
  readonly images: readonly PreviewImage[]
  readonly options: readonly PreviewOption[]
  readonly comment: PreviewComment | null
  readonly openButton: OpenButtonFacts
}

export interface SidebarEntry {
  readonly label: string
  readonly count: string | null
}

export interface SidebarFacts {
  readonly headerLines: readonly string[]
  readonly entries: readonly SidebarEntry[]
}

export interface FilterChips {
  readonly issue?: string
  readonly session?: string
}

export async function readRowIds(page: Page): Promise<string[]> {
  return page.evaluate((listSelector: string) => {
    return [...document.querySelectorAll(`${listSelector} [id^="inbox-row-"]`)].map((row) => {
      if (!(row instanceof HTMLElement)) throw new Error("a waiting row is not an element")
      if (!row.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
        throw new Error(`hidden waiting row: ${row.id}`)
      }
      if (!row.id.startsWith("inbox-row-")) throw new Error(`unexpected row id: ${row.id}`)
      return row.id.slice("inbox-row-".length)
    })
  }, LIST_SELECTOR)
}

export async function readGroups(page: Page) {
  return page.evaluate((listSelector: string) => {
    return [...document.querySelectorAll(`${listSelector} section`)].map((section) => {
      const heading = section.querySelector<HTMLElement>(":scope > h2")
      if (heading && !heading.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
        throw new Error(`hidden group heading: ${heading.innerText}`)
      }
      const rows = section.querySelectorAll(':scope > [data-slot="item-group"] > [id^="inbox-row-"]')
      return {
        heading: heading?.innerText ?? null,
        ids: [...rows].map((row) => row.id.slice("inbox-row-".length)),
      }
    })
  }, LIST_SELECTOR)
}

export async function readSelectedId(page: Page): Promise<string | undefined> {
  return page.evaluate((listSelector: string) => {
    const selected = [
      ...document.querySelectorAll(`${listSelector} [id^="inbox-row-"][aria-current="true"]`),
    ]
    if (selected.length === 0) return undefined
    if (selected.length > 1) throw new Error(`several selected rows: ${String(selected.length)}`)
    const row = selected[0]
    if (!(row instanceof HTMLElement) || !row.id.startsWith("inbox-row-")) {
      throw new Error("the selected row has an unexpected shape")
    }
    return row.id.slice("inbox-row-".length)
  }, LIST_SELECTOR)
}

export async function readRow(page: Page, id: string): Promise<RowFacts> {
  return page.evaluate(async ({ listSelector, rowId }) => {
    const row = document.getElementById(`inbox-row-${rowId}`)
    if (!(row instanceof HTMLElement)) throw new Error(`no waiting row: ${rowId}`)
    if (!row.closest(listSelector)) throw new Error(`row ${rowId} is outside the waiting list`)
    const visibility = { checkOpacity: true, checkVisibilityCSS: true }
    if (!row.checkVisibility(visibility)) throw new Error(`hidden waiting row: ${rowId}`)
    const title = row.querySelector('[data-slot="item-title"]')
    const question = row.querySelector('[data-slot="item-description"]')
    if (!(title instanceof HTMLElement) || !(question instanceof HTMLElement)) {
      throw new Error(`row ${rowId} has no title or question`)
    }
    if (!title.checkVisibility(visibility) || !question.checkVisibility(visibility)) {
      throw new Error(`row ${rowId} title or question is hidden`)
    }
    const badges = [...row.querySelectorAll<HTMLElement>('[data-slot="badge"]')].map((badge) => {
      if (!badge.checkVisibility(visibility)) {
        throw new Error(`hidden badge in row ${rowId}: ${badge.textContent}`)
      }
      return badge.innerText.trim()
    })
    const images = await Promise.all(
      [...row.querySelectorAll("img")].map(async (image) => {
        await image.decode()
        return {
          src: image.getAttribute("src") ?? "",
          alt: image.getAttribute("alt") ?? "",
          naturalWidth: image.naturalWidth,
          visible: image.checkVisibility(visibility),
        }
      })
    )
    return {
      title: title.innerText,
      question: question.innerText,
      badges,
      images,
      selected: row.getAttribute("aria-current") === "true",
    }
  }, { listSelector: LIST_SELECTOR, rowId: id })
}

export async function readPreview(page: Page): Promise<PreviewFacts> {
  return page.evaluate(async (previewSelector: string) => {
    const preview = document.querySelector(previewSelector)
    if (!(preview instanceof HTMLElement)) throw new Error("no preview")
    const visibility = { checkOpacity: true, checkVisibilityCSS: true }
    const heading = preview.querySelector("h2")
    if (!(heading instanceof HTMLElement)) throw new Error("the preview has no heading")
    const header = heading.parentElement
    const content = header?.parentElement
    const question = content?.querySelector(":scope > p")
    if (!(header instanceof HTMLElement) || !(content instanceof HTMLElement) || !(question instanceof HTMLElement)) {
      throw new Error("the preview has no header or question")
    }
    if (!heading.checkVisibility(visibility) || !question.checkVisibility(visibility)) {
      throw new Error("the preview title or question is hidden")
    }
    const badges = [...header.querySelectorAll<HTMLElement>('[data-slot="badge"]')].map((badge) => {
      if (!badge.checkVisibility(visibility)) {
        throw new Error(`hidden badge in preview: ${badge.textContent}`)
      }
      return badge.innerText.trim()
    })
    const issueButton = header.querySelector('button[aria-label^="Szűrés erre az issue-ra: "]')
    const sessionButton = header.querySelector('button[aria-label^="Szűrés erre a sessionre: "]')
    const images = await Promise.all(
      [...preview.querySelectorAll("img")].map(async (image) => {
        await image.decode()
        return {
          src: image.getAttribute("src") ?? "",
          alt: image.getAttribute("alt") ?? "",
          naturalWidth: image.naturalWidth,
          visible: image.checkVisibility(visibility),
        }
      })
    )
    const optionGroup = preview.querySelector('[role="group"][aria-label="Lehetőségek"]')
    const options = optionGroup
      ? [...optionGroup.children].map((item) => {
          const label = item.querySelector('[data-slot="item-title"]')
          const description = item.querySelector("p")
          if (!(label instanceof HTMLElement) || !(description instanceof HTMLElement)) {
            throw new Error("a preview option has no label or description")
          }
          const recommended = item.querySelector('[data-slot="badge"]')
          if (!label.checkVisibility(visibility) || !description.checkVisibility(visibility)) {
            throw new Error(`hidden preview option: ${label.textContent}`)
          }
          if (recommended && !recommended.checkVisibility(visibility)) {
            throw new Error(`hidden recommendation for: ${label.textContent}`)
          }
          return {
            label: label.innerText,
            description: description.innerText,
            recommended: recommended instanceof HTMLElement && recommended.innerText.trim() === "Javasolt",
          }
        })
      : []
    const commentHeading = preview.querySelector("h3")
    let comment: { text: string; waiting: string } | null = null
    if (commentHeading instanceof HTMLElement) {
      const text = commentHeading.nextElementSibling
      const waiting = text?.nextElementSibling
      if (!(text instanceof HTMLElement) || !(waiting instanceof HTMLElement)) {
        throw new Error("the preview comment is incomplete")
      }
      if (!text.checkVisibility(visibility) || !waiting.checkVisibility(visibility)) {
        throw new Error("the preview comment is hidden")
      }
      comment = { text: text.innerText, waiting: waiting.innerText }
    }
    const openButton = [...preview.querySelectorAll("button")].find((button) =>
      button.textContent.includes("Megnyitás")
    )
    if (!(openButton instanceof HTMLElement)) throw new Error("no open button in the preview")
    const kbd = openButton.querySelector('[data-slot="kbd"]')
    const arrow = kbd?.querySelector('span[aria-hidden="true"]')
    const enter = kbd?.querySelector("span.sr-only")
    return {
      title: heading.innerText,
      question: question.innerText,
      badges,
      issueFilterLabel: issueButton?.getAttribute("aria-label") ?? null,
      sessionFilterLabel: sessionButton?.getAttribute("aria-label") ?? null,
      images,
      options,
      comment,
      openButton: {
        slot: openButton.getAttribute("data-slot"),
        visible: openButton.checkVisibility(visibility),
        filled: openButton.classList.contains("bg-primary"),
        hasKbd: kbd !== null,
        kbdSlot: kbd?.getAttribute("data-slot") ?? null,
        kbdTag: kbd?.tagName.toLowerCase() ?? "",
        kbdVisible: kbd instanceof HTMLElement && kbd.checkVisibility(visibility),
        arrowText: arrow?.textContent ?? "",
        arrowVisible: arrow instanceof HTMLElement && arrow.checkVisibility(visibility),
        enterText: enter?.textContent ?? "",
        enterClass: enter?.className ?? "",
      },
    }
  }, PREVIEW_SELECTOR)
}

export async function readBreadcrumbPage(page: Page): Promise<string> {
  return page.evaluate(() => {
    const page = document.querySelector('header [data-slot="breadcrumb-page"]')
    if (!(page instanceof HTMLElement)) throw new Error("no breadcrumb page in the header")
    if (!page.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
      throw new Error("the breadcrumb page is hidden")
    }
    return page.innerText
  })
}

export async function readSidebar(page: Page): Promise<SidebarFacts> {
  return page.evaluate(() => {
    const visibility = { checkOpacity: true, checkVisibilityCSS: true }
    const header = document.querySelector('[data-slot="sidebar-header"]')
    const headerLines =
      header instanceof HTMLElement
        ? header.innerText.split("\n").map((line) => line.trim()).filter((line) => line !== "")
        : []
    const entries = [...document.querySelectorAll('[data-sidebar="menu-item"]')].map((item) => {
      const button = item.querySelector('[data-sidebar="menu-button"]')
      if (!(button instanceof HTMLElement)) throw new Error("a sidebar menu item has no button")
      if (!button.checkVisibility(visibility)) {
        throw new Error(`hidden sidebar entry: ${button.textContent}`)
      }
      const badge = item.querySelector('[data-slot="sidebar-menu-badge"]')
      if (badge instanceof HTMLElement && !badge.checkVisibility(visibility)) {
        throw new Error(`hidden sidebar badge: ${button.textContent}`)
      }
      return {
        label: button.innerText.trim(),
        count: badge instanceof HTMLElement ? badge.innerText.trim() : null,
      }
    })
    return { headerLines, entries }
  })
}

export async function readFilterChips(page: Page): Promise<FilterChips> {
  return page.evaluate(() => {
    const visibility = { checkOpacity: true, checkVisibilityCSS: true }
    function chipText(label: string): string | undefined {
      const button = document.querySelector(`button[aria-label="${label}"]`)
      if (!(button instanceof HTMLElement)) return undefined
      const badge = button.closest('[data-slot="badge"]')
      if (!(badge instanceof HTMLElement)) throw new Error(`filter chip for ${label} has no badge`)
      if (!badge.checkVisibility(visibility)) {
        throw new Error(`hidden filter chip for ${label}`)
      }
      return badge.innerText.trim()
    }
    const issue = chipText("Issue-szűrő törlése")
    const session = chipText("Sessionszűrő törlése")
    return {
      ...(issue === undefined ? {} : { issue }),
      ...(session === undefined ? {} : { session }),
    }
  })
}

export async function readSearchValue(page: Page): Promise<string> {
  return page.locator("#inbox-query").inputValue()
}

export async function searchHasFocus(page: Page): Promise<boolean> {
  return page.evaluate(() => document.activeElement?.id === "inbox-query")
}
