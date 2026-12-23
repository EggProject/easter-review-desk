import { isDeepStrictEqual } from "node:util"
import { expect, type Page } from "@playwright/test"
import type { Submission } from "@easter-review-desk/contract/domain/submission"

export interface PictureRead {
  readonly width: number
  readonly height: number
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface CardRead {
  readonly title: string
  readonly url: string
  readonly sent: string
  readonly notes: readonly string[]
  readonly pictures: readonly PictureRead[]
  readonly badges: readonly string[]
  readonly buttons: readonly string[]
}

export interface ScreenRead {
  readonly counter: string | null
  readonly groups: readonly { readonly heading: string; readonly cards: readonly CardRead[] }[]
}

export interface DialogRead {
  readonly title: string
  readonly description: string
  readonly session: string
  readonly issue: string
  readonly save: boolean
  readonly placeholders: number
}

interface GroupState {
  readonly counter: string
  readonly groups: readonly { readonly title: string; readonly cards: readonly { readonly id: string; readonly sent: string; readonly badges: readonly string[] }[] }[]
}

// CSS locators: an open modal dialog hides the screen and the sidebar from the accessibility tree.
const screen = (page: Page, title = "Beküldések") => page.locator(`section[aria-label="${title}"]`)
export const counter = (page: Page) => page.locator('[data-slot="sidebar-menu-item"]')
  .filter({ has: page.getByText("Beküldések", { exact: true }) }).locator('[data-slot="sidebar-menu-badge"]')
// The assignment dialog itself: a toast is a dialog as well.
export const dialog = (page: Page) => page.locator('[data-slot="dialog-content"]')
export const pictures = (page: Page) => screen(page).locator("figure img")

export async function openSubmissions(page: Page, title = "Beküldések") {
  await page.getByRole("button", { name: title, exact: true }).click()
  await expect(screen(page, title)).toBeVisible()
  await screen(page, title).locator("figure img").evaluateAll((images) => Promise.all(images.map(async (image) => {
    if (!(image instanceof HTMLImageElement)) throw new Error("Expected a submission picture")
    await image.decode()
  })))
}

// The footer button of the first card in the first group, as the plan's step names it.
export async function openAssignment(page: Page, title = "Beküldések") {
  await screen(page, title).locator('[data-slot="card"]').first().locator('[data-slot="card-footer"] button').click()
  await expect(dialog(page)).toBeVisible()
  await expect(page.locator("[data-starting-style]")).toHaveCount(0)
}

export async function choose(page: Page, label: string, value: string) {
  await dialog(page).getByRole("combobox", { name: label }).click()
  await page.getByRole("option", { name: value, exact: true }).click()
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

export async function readScreen(page: Page): Promise<ScreenRead> {
  const groups = await screen(page).locator("section").evaluateAll((sections) => sections.map((section) => {
    const text = (element: Element | null | undefined) => element?.textContent ?? ""
    const round = (value: number) => Math.round(value * 1000) / 1000
    return {
      heading: text(section.querySelector("h2")),
      cards: [...section.querySelectorAll('[data-slot="card"]')].map((card) => {
        const [url, sent] = [...card.querySelectorAll('[data-slot="card-description"]')]
        return {
          title: text(card.querySelector('[data-slot="card-title"]')),
          url: text(url),
          sent: text(sent),
          notes: [...card.querySelectorAll("figcaption")].map(text),
          pictures: [...card.querySelectorAll("figure")].map((figure) => {
            const image = figure.querySelector("img")
            const frame = figure.querySelector('[aria-hidden="true"]')
            if (!(image instanceof HTMLImageElement) || !frame) throw new Error("Missing submission picture or frame")
            const shown = image.getBoundingClientRect()
            const box = frame.getBoundingClientRect()
            return {
              width: image.naturalWidth, height: image.naturalHeight,
              x: round((box.x - shown.x) / shown.width), y: round((box.y - shown.y) / shown.height),
              w: round(box.width / shown.width), h: round(box.height / shown.height),
            }
          }),
          badges: [...card.querySelectorAll('[data-slot="card-footer"] [data-slot="badge"]')].map(text),
          buttons: [...card.querySelectorAll('[data-slot="card-footer"] button')].map(text),
        }
      }),
    }
  }))
  const shown = counter(page)
  return { counter: await shown.count() === 1 ? await shown.innerText() : null, groups }
}

export async function readDialog(page: Page): Promise<DialogRead | null> {
  const open = dialog(page)
  if (await open.count() === 0) return null
  const value = (label: string) => open.getByRole("combobox", { name: label }).locator('[data-slot="select-value"]').innerText()
  return {
    title: await open.locator('[data-slot="dialog-title"]').innerText(),
    description: await open.locator('[data-slot="dialog-description"]').innerText(),
    session: await value("Munkamenet"),
    issue: await value("Issue"),
    save: await open.getByRole("button", { name: "Hozzárendelés", exact: true }).isEnabled(),
    placeholders: await open.locator('[data-slot="select-trigger"][data-placeholder]').count(),
  }
}

// Every picture of the screen in order: decoded size and the bytes the page actually loaded.
export async function readPictures(page: Page) {
  return pictures(page).evaluateAll((nodes) => Promise.all(nodes.map(async (node) => {
    if (!(node instanceof HTMLImageElement)) throw new Error("Expected a submission picture")
    await node.decode()
    const response = await fetch(node.currentSrc)
    if (!response.ok) throw new Error("Missing submission picture")
    const bytes = new Uint8Array(await response.arrayBuffer())
    return { width: node.naturalWidth, height: node.naturalHeight, data: bytes.toBase64() }
  })))
}

// The input decides the output: each submission's title, address, notes and picture frames come from the sample.
export function expectedScreen(state: GroupState, submissions: readonly Submission[]): ScreenRead {
  return {
    counter: state.counter,
    groups: state.groups.map(({ title, cards }) => ({
      heading: `${title} (${String(cards.length)})`,
      cards: cards.map(({ id, sent, badges }) => {
        const submission = submissions.find((item) => item.id === id)
        if (!submission) throw new Error(`Missing sample submission ${id}`)
        return {
          title: submission.pageTitle, url: submission.pageUrl, sent,
          notes: submission.marks.map(({ note }) => note),
          pictures: submission.marks.map(({ picture: { width, height, x, y, w, h } }) => ({ width, height, x, y, w, h })),
          badges, buttons: badges.length === 0 ? ["Hozzárendelés"] : [],
        }
      }),
    })),
  }
}

export function screenProblems(read: ScreenRead, expected: ScreenRead) {
  const problems: string[] = []
  if (read.counter !== expected.counter) problems.push(`counter ${String(read.counter)}`)
  if (read.groups.length !== expected.groups.length) problems.push(`${String(read.groups.length)} groups`)
  expected.groups.forEach((group, index) => {
    const shown = read.groups[index]
    if (shown?.heading !== group.heading) problems.push(`group ${String(index)}: ${String(shown?.heading)}`)
    if (shown?.cards.length !== group.cards.length) problems.push(`${group.heading}: ${String(shown?.cards.length)} cards`)
    group.cards.forEach((card, position) => {
      const actual = shown?.cards[position]
      const at = `${group.heading} card ${String(position)}`
      for (const field of ["title", "url", "sent", "notes", "badges", "buttons"] as const) {
        if (!isDeepStrictEqual(actual?.[field], card[field])) problems.push(`${at}: ${field} ${JSON.stringify(actual?.[field])}`)
      }
      if (actual?.pictures.length !== card.pictures.length) problems.push(`${at}: ${String(actual?.pictures.length)} pictures`)
      card.pictures.forEach((picture, number) => {
        const got = actual?.pictures[number]
        if (got?.width !== picture.width || got.height !== picture.height) problems.push(`${at} picture ${String(number)}: size`)
        else if ((["x", "y", "w", "h"] as const).some((side) => got[side] !== picture[side])) {
          problems.push(`${at} picture ${String(number)}: frame ${JSON.stringify(got)}`)
        }
      })
    })
  })
  return problems
}

export function dialogProblems(read: DialogRead | null, expected: DialogRead) {
  if (!read) return ["no assignment dialog"]
  const actual: Record<string, unknown> = { ...read }
  return Object.entries(expected).flatMap(([field, value]) =>
    actual[field] === value ? [] : [`${field} ${String(actual[field])}`])
}
