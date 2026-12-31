import { isServeLine } from "@easter-review-desk/browser-harness/guards"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as common } from "@easter-review-desk/browser-harness/config"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { isAboveSelection } from "./selection.ts"
import { evidencePath, suite } from "./config.ts"
import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, type Locator, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { readDeskReviews, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { textItem } from "../app-routes/fixtures.ts"
import { deskTest } from "../app-routes/harness.ts"
import { openDeskPage } from "../app-routes/reads.ts"
import { uploadTextFixture } from "./fixture-source.ts"
import { goldenFile, isTextDiffGolden, type TextDiffGolden } from "./golden.ts"

const appTest = deskTest()
const evidenceFolder = evidencePath(suite.evidence)
const saveEvidenceFolder = evidencePath(suite.saveEvidence)

type Side = "before" | "after"

interface CharBox {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

interface Box {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

const fixtureTest = test.extend<{ fixtureUrl: string }>({
  fixtureUrl: async ({}, use) => {
    const service = await startService("packages/test-kit/browser/text-diff/serve.ts")
    try {
      if (!isServeLine(service.line)) throw new Error("Missing text fixture URL")
      await use(service.line.url)
    } finally {
      await service.stop()
    }
  },
})

let golden: TextDiffGolden

fixtureTest.beforeAll(async () => {
  const value: unknown = JSON.parse(await readFile(goldenFile, "utf8"))
  if (!isTextDiffGolden(value)) throw new Error("the text diff golden is invalid")
  golden = value
  await mkdir(evidenceFolder, { recursive: true })
})

async function openText(page: Page, fixtureUrl: string): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: common.rendering.colorScheme })
  const reviewId = await uploadTextFixture(fixtureUrl, golden.reviewId)
  await page.goto(`${fixtureUrl}/?review=${encodeURIComponent(reviewId)}`)
  await page.waitForSelector('[data-testid="text-workspace"]')
}

// The character boxes move when the web font replaces the fallback font, so they are read once every font has loaded.
async function charBox(page: Page, side: Side, index: number): Promise<CharBox> {
  const box = await page.evaluate(
    async ({ side, index }) => {
      await document.fonts.ready
      const root = document.querySelector<HTMLElement>(
        `[data-text-side="${side}"]`
      )
      if (!root) return null
      for (const segment of root.querySelectorAll<HTMLElement>("[data-start]")) {
        const start = Number(segment.dataset.start)
        const text = segment.firstChild
        if (!(text instanceof Text) || text.length === 0) continue
        if (index < start || index >= start + text.length) continue
        const range = document.createRange()
        range.setStart(text, index - start)
        range.setEnd(text, index - start + 1)
        const rect = range.getBoundingClientRect()
        return {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
        }
      }
      return null
    },
    { side, index }
  )
  if (!box) throw new Error(`no character ${String(index)} on the ${side} side`)
  return box
}

async function dragSelection(page: Page, side: Side, start: number, end: number): Promise<void> {
  const first = await charBox(page, side, start)
  const last = await charBox(page, side, end - 1)
  await page.mouse.move(first.left + 1, (first.top + first.bottom) / 2)
  await page.mouse.down()
  await page.mouse.move(last.right - 1, (last.top + last.bottom) / 2, { steps: suite.selectionSteps })
  await page.mouse.up()
}

function markButton(page: Page): Locator {
  return page.getByRole("button", { name: /^Megjelölés/ })
}

function draftForm(page: Page): Locator {
  return page.getByTestId("text-mark-form")
}

async function selectionBox(page: Page): Promise<Box | null> {
  return page.evaluate(() => {
    const selection = document.getSelection()
    if (!selection || selection.rangeCount === 0) return null
    const rect = selection.getRangeAt(0).getBoundingClientRect()
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
    }
  })
}

async function buttonOverSelection(page: Page): Promise<boolean> {
  const box = await markButton(page).boundingBox()
  const selection = await selectionBox(page)
  if (!box || !selection) return false
  return isAboveSelection(box, selection, suite)
}

async function resolvedDiffColours(
  page: Page,
  removed: { token: string; alpha: number },
  added: { token: string; alpha: number }
) {
  return page.evaluate(
    ({ removed, added }) => {
      const removedElement = document.querySelector<HTMLElement>(
        '[data-text-side="before"] del'
      )
      const addedElement = document.querySelector<HTMLElement>(
        '[data-text-side="after"] ins'
      )
      if (!removedElement || !addedElement) return null
      const canvas = document.createElement("canvas")
      canvas.width = 1
      canvas.height = 1
      const context = canvas.getContext("2d")
      if (!context) return null
      function pixel(color: string): number[] | null {
        if (!context) return null
        context.clearRect(0, 0, 1, 1)
        context.fillStyle = color
        context.fillRect(0, 0, 1, 1)
        return Array.from(context.getImageData(0, 0, 1, 1).data)
      }
      function expected(style: { token: string; alpha: number }): number[] | null {
        const probe = document.createElement("div")
        probe.style.backgroundColor = `color-mix(in oklab, var(${style.token}) ${String(style.alpha * 100)}%, transparent)`
        document.body.append(probe)
        const color = getComputedStyle(probe).backgroundColor
        probe.remove()
        return pixel(color)
      }
      return {
        removedDecoration: getComputedStyle(removedElement).textDecorationLine,
        addedDecoration: getComputedStyle(addedElement).textDecorationLine,
        removedPixel: pixel(getComputedStyle(removedElement).backgroundColor),
        addedPixel: pixel(getComputedStyle(addedElement).backgroundColor),
        expectedRemoved: expected(removed),
        expectedAdded: expected(added),
      }
    },
    { removed, added }
  )
}

interface StoredMarker {
  readonly id: string
  readonly n: number
  readonly author: string
  readonly note: string
  readonly passage?: {
    readonly side: string
    readonly start: number
    readonly end: number
    readonly quote: string
  }
}

function storedField(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) {
    throw new Error(`expected an object for ${key}`)
  }
  return Object.entries(value).find(([name]) => name === key)?.[1]
}

function storedString(value: unknown, key: string): string {
  const field = storedField(value, key)
  if (typeof field !== "string") throw new Error(`expected a string: ${key}`)
  return field
}

function storedNumber(value: unknown, key: string): number {
  const field = storedField(value, key)
  if (typeof field !== "number") throw new Error(`expected a number: ${key}`)
  return field
}

function readStoredMarker(value: unknown): StoredMarker {
  const passage = storedField(value, "passage")
  return {
    id: storedString(value, "id"),
    n: storedNumber(value, "n"),
    author: storedString(value, "author"),
    note: storedString(value, "note"),
    ...(passage === undefined
      ? {}
      : {
          passage: {
            side: storedString(passage, "side"),
            start: storedNumber(passage, "start"),
            end: storedNumber(passage, "end"),
            quote: storedString(passage, "quote"),
          },
        }),
  }
}

function readStoredMarkers(value: unknown): StoredMarker[] {
  const markers = storedField(value, "markers")
  if (!Array.isArray(markers)) throw new Error("expected a marker array")
  return markers.map(readStoredMarker)
}

async function storedMarkers(page: Page): Promise<StoredMarker[]> {
  const url = new URL(page.url())
  const reviewId = url.searchParams.get("review")
  if (reviewId === null || reviewId === "") {
    throw new Error("missing fixture review id")
  }
  const response = await page.request.get(
    `${url.origin}/fixture/state/${encodeURIComponent(reviewId)}`
  )
  expect(response.status()).toBe(200)
  return readStoredMarkers(await response.json())
}

appTest("saves an own passage once and restores the exact note and highlight after reload", async ({
  deskUrl,
  page,
}) => {
  const item = textItem({
    title: "Szállítási tájékoztató",
    question: "Egyértelmű a tájékoztató?",
  })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files)
  const url = `${deskUrl}/?review=${encodeURIComponent(reviewId)}`
  const errors: Error[] = []
  page.on("pageerror", (error) => { errors.push(error) })
  await openDeskPage(page, url)
  await expect(page.getByTestId("text-workspace")).toBeVisible()

  const passage = { side: "after", start: 6, end: 17, quote: "tájékoztató" } as const
  const note = "A tájékoztató legyen pontosabb.\nA díjat is írd ki."
  await dragSelection(page, passage.side, passage.start, passage.end)
  await expect(markButton(page)).toHaveAttribute("data-passage-quote", passage.quote)
  await markButton(page).click()
  await draftForm(page).getByRole("textbox").fill(note)
  await draftForm(page).getByRole("button", { name: "Mentés", exact: true }).click()

  await expect(draftForm(page)).toHaveCount(0)
  const row = page.getByTestId("text-mark-row")
  await expect(row).toHaveCount(1)
  const storedReview = (await readDeskReviews(deskUrl)).find(({ id }) => id === reviewId)
  expect(storedReview?.markers).toHaveLength(1)
  const saved = storedReview?.markers[0]
  expect(saved).toMatchObject({ author: "user", note, passage })
  if (!saved) throw new Error("Missing stored marker")
  const savedId = saved.id

  async function expectSavedPassage() {
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute("data-mark-id", savedId)
    await expect(row).toHaveAttribute("data-passage-start", String(passage.start))
    await expect(row).toHaveAttribute("data-passage-end", String(passage.end))
    await expect(row.getByText("Te · Utána", { exact: true })).toBeVisible()
    await expect(row.getByText(`„${passage.quote}”`, { exact: true })).toBeVisible()
    expect(await row.getByText(note, { exact: true }).textContent()).toBe(note)
    await expect(page.locator('[data-text-side="after"] mark')).toHaveText(passage.quote)
    await expect(page.locator('[data-text-side="before"] mark')).toHaveCount(0)
  }

  await expectSavedPassage()
  await page.reload()
  await expect(page).toHaveURL(url)
  await expectSavedPassage()
  expect(errors).toEqual([])
  await row.scrollIntoViewIfNeeded()
  await mkdir(saveEvidenceFolder, { recursive: true })
  await page.screenshot({ path: join(saveEvidenceFolder, "text-mark-reloaded.png") })
})

fixtureTest("matches the plan picture state at 1440 x 900: two columns, red removals, green additions and the first sentence selected", async ({
  page,
  fixtureUrl,
}) => {
  await page.setViewportSize({
    width: golden.viewport.width,
    height: golden.viewport.height,
  })
  await openText(page, fixtureUrl)

  const cards = page.locator("[data-slot='card'][data-side]")
  await expect(cards).toHaveCount(golden.columns)
  const titles = await page.locator("[data-slot='card-title']").allTextContents()
  expect(titles).toEqual(golden.titles)

  const colours = await resolvedDiffColours(
    page,
    { token: golden.removed.token, alpha: golden.removed.alpha },
    { token: golden.added.token, alpha: golden.added.alpha }
  )
  expect(colours).not.toBeNull()
  if (!colours) return
  expect(colours.removedDecoration).toContain(golden.removed.decoration)
  expect(colours.addedDecoration).toBe(golden.added.decoration)
  expect(colours.removedPixel).toEqual(colours.expectedRemoved)
  expect(colours.addedPixel).toEqual(colours.expectedAdded)
  expect(colours.removedPixel?.[0]).toBeGreaterThan(colours.removedPixel?.[1] ?? 0)
  expect(colours.addedPixel?.[1]).toBeGreaterThan(colours.addedPixel?.[0] ?? 0)

  await dragSelection(
    page,
    golden.selection.side,
    golden.selection.start,
    golden.selection.end
  )
  const button = markButton(page)
  await expect(button).toBeVisible()
  await expect(button).toHaveAttribute(
    "data-passage-start",
    String(golden.selection.start)
  )
  await expect(button).toHaveAttribute(
    "data-passage-end",
    String(golden.selection.end)
  )
  await expect(button).toHaveAttribute("data-passage-quote", golden.selection.quote)

  expect(await rendered(page, () => buttonOverSelection(page), matches(true))).toBe(true)
})

fixtureTest("shows red struck deletions and green additions inside their card at 1400 pixels, and the combined hint", async ({
  page,
  fixtureUrl,
}) => {
  await page.setViewportSize({ width: common.scenarios.desktopWidth, height: common.scenarios.desktopHeight })
  await openText(page, fixtureUrl)

  const colours = await resolvedDiffColours(
    page,
    { token: golden.removed.token, alpha: golden.removed.alpha },
    { token: golden.added.token, alpha: golden.added.alpha }
  )
  expect(colours).not.toBeNull()
  if (!colours) return
  expect(colours.removedDecoration).toContain("line-through")
  expect(colours.addedDecoration).toBe("none")
  expect(colours.removedPixel).toEqual(colours.expectedRemoved)
  expect(colours.addedPixel).toEqual(colours.expectedAdded)

  for (const side of ["before", "after"] as const) {
    const fits = await page.evaluate((side) => {
      const card = document.querySelector<HTMLElement>(`[data-side="${side}"]`)
      const text = document.querySelector<HTMLElement>(
        `[data-text-side="${side}"]`
      )
      if (!card || !text) return null
      const cardBox = card.getBoundingClientRect()
      const textBox = text.getBoundingClientRect()
      return {
        cardFits: card.scrollWidth <= card.clientWidth,
        textFits: text.scrollWidth <= text.clientWidth,
        inside:
          textBox.left >= cardBox.left - 1 &&
          textBox.right <= cardBox.right + 1 &&
          textBox.top >= cardBox.top - 1 &&
          textBox.bottom <= cardBox.bottom + 1,
      }
    }, side)
    expect(fits).toEqual({ cardFits: true, textFits: true, inside: true })
  }

  const sideToggle = page.getByRole("button", { name: "Egymás mellett" })
  const combinedToggle = page.getByRole("button", { name: "Egyben" })
  await expect(sideToggle).toHaveAttribute("aria-pressed", "true")
  await expect(combinedToggle).toHaveAttribute("aria-pressed", "false")
  await expect(page.getByRole("heading", { name: "Jelölések" })).toBeVisible()
  const agentRow = page
    .getByTestId("text-mark-row")
    .filter({ hasText: "Figyeld meg az ingyenes szállításra vonatkozó ígéretet." })
  await expect(agentRow).toContainText("„ingyen szállítunk”")
  await expect(agentRow).toHaveAttribute("data-passage-start", "108")
  await expect(agentRow).toHaveAttribute("data-passage-end", "125")
  await expect(markButton(page)).toHaveCount(0)

  await page.screenshot({ path: join(evidenceFolder, "text-diff.png") })

  await combinedToggle.click()
  await expect(page.getByText(golden.hint, { exact: true })).toBeVisible()
  await expect(page.locator("[data-slot='card-title']")).toHaveText("Változások")
})

fixtureTest("puts the Megjelölés button over a mouse selection, follows a Shift and arrow extension, and saves the exact offsets", async ({
  page,
  fixtureUrl,
}) => {
  await page.setViewportSize({ width: common.scenarios.desktopWidth, height: common.scenarios.desktopHeight })
  await openText(page, fixtureUrl)

  await dragSelection(page, "before", 0, 17)
  const button = markButton(page)
  await expect(button).toBeVisible()

  let presses = 0
  while (presses < suite.maxPresses) {
    const selected = await page.evaluate(
      () => document.getSelection()?.toString() ?? ""
    )
    if (selected.trim().length === 43 && selected.trim().endsWith(".")) break
    await page.keyboard.press("Shift+ArrowRight")
    presses += 1
  }
  const selected = await page.evaluate(
    () => document.getSelection()?.toString() ?? ""
  )
  expect(selected.trim()).toBe(golden.selection.quote)

  await expect(button).toHaveAttribute("data-passage-start", "0")
  await expect(button).toHaveAttribute("data-passage-end", "43")
  await expect(button).toHaveAttribute("data-passage-quote", golden.selection.quote)

  expect(await rendered(page, () => buttonOverSelection(page), matches(true))).toBe(true)

  await page.screenshot({ path: join(evidenceFolder, "text-selection.png") })

  await button.click()
  const form = draftForm(page)
  await expect(form).toBeVisible()
  await expect(form).toHaveAttribute("data-passage-start", "0")
  await expect(form).toHaveAttribute("data-passage-end", "43")
  await expect(form).toHaveAttribute("data-passage-quote", golden.selection.quote)

  await page.getByLabel("Mit látsz itt?").fill("Ez a mondat rendben van.")
  await page.getByRole("button", { name: "Mentés" }).click()
  await expect(form).toHaveCount(0)

  const saved = page
    .getByTestId("text-mark-row")
    .filter({ hasText: "Ez a mondat rendben van." })
  await expect(saved).toHaveAttribute("data-passage-start", "0")
  await expect(saved).toHaveAttribute("data-passage-end", "43")
  await expect(saved).toHaveAttribute("data-passage-quote", golden.selection.quote)
})

fixtureTest("opens the mark form from the M key on a second pass", async ({ page, fixtureUrl }) => {
  await page.setViewportSize({ width: common.scenarios.desktopWidth, height: common.scenarios.desktopHeight })
  await openText(page, fixtureUrl)

  await dragSelection(page, "before", 0, 43)
  await expect(markButton(page)).toBeVisible()
  await page.keyboard.press("m")
  const form = draftForm(page)
  await expect(form).toBeVisible()
  await expect(form).toHaveAttribute("data-passage-quote", golden.selection.quote)

  await page.getByRole("button", { name: "Mégse" }).click()
  await expect(form).toHaveCount(0)
  await expect(markButton(page)).toHaveCount(0)
})

fixtureTest("saves the trimmed quote beside an earlier mark number without its digits and shows the exact note", async ({
  page,
  fixtureUrl,
}) => {
  await page.setViewportSize({ width: common.scenarios.desktopWidth, height: common.scenarios.desktopHeight })
  await openText(page, fixtureUrl)

  await dragSelection(page, "before", 44, 81)
  await markButton(page).click()
  await page.getByLabel("Mit látsz itt?").fill("A második mondat marad.")
  await page.getByRole("button", { name: "Mentés" }).click()
  await expect(draftForm(page)).toHaveCount(0)

  await dragSelection(page, "before", 43, 82)
  const button = markButton(page)
  await expect(button).toBeVisible()
  await expect(button).toHaveAttribute("data-passage-start", "44")
  await expect(button).toHaveAttribute("data-passage-end", "81")
  await expect(button).toHaveAttribute(
    "data-passage-quote",
    "A pontos összeget a pénztárban látod."
  )

  await button.click()
  const form = draftForm(page)
  await expect(form).toHaveAttribute("data-passage-start", "44")
  await expect(form).toHaveAttribute("data-passage-end", "81")
  await expect(form).toHaveAttribute(
    "data-passage-quote",
    "A pontos összeget a pénztárban látod."
  )

  const note = "A pontos összeg hiányzik."
  await page.getByLabel("Mit látsz itt?").fill(note)
  await page.getByRole("button", { name: "Mentés" }).click()
  await expect(draftForm(page)).toHaveCount(0)

  const saved = page.getByTestId("text-mark-row").filter({ hasText: note })
  await expect(saved).toHaveAttribute("data-mark-number", "3")
  await expect(saved).toHaveAttribute("data-passage-start", "44")
  await expect(saved).toHaveAttribute("data-passage-end", "81")
  await expect(saved).toHaveAttribute(
    "data-passage-quote",
    "A pontos összeget a pénztárban látod."
  )
  await expect(saved).toContainText("„A pontos összeget a pénztárban látod.”")
  await expect(saved).toContainText(note)

  await saved.click()
  const savedId = await saved.getAttribute("data-mark-id")
  if (!savedId) throw new Error("Missing saved mark ID")
  const mark = page.locator(`mark[data-mark-ids~="${savedId}"]`).first()
  await expect(mark).toBeVisible()
  const weight = await mark.evaluate(
    (element) => getComputedStyle(element).fontWeight
  )
  expect(weight).toBe("600")

  await saved.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(evidenceFolder, "text-saved.png") })
})

fixtureTest("offers no mark control for a keyboard-only, cross-column or empty selection and keeps the dim view selector reachable", async ({
  page,
  fixtureUrl,
}) => {
  await page.setViewportSize({ width: common.scenarios.desktopWidth, height: common.scenarios.desktopHeight })
  await openText(page, fixtureUrl)

  await page.getByTestId("text-workspace").click({ position: { x: 4, y: 4 } })
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press("Shift+ArrowRight")
  }
  await expect(markButton(page)).toHaveCount(0)

  const from = await charBox(page, "before", 10)
  const to = await charBox(page, "after", 10)
  await page.mouse.move(from.left + 1, (from.top + from.bottom) / 2)
  await page.mouse.down()
  await page.mouse.move(to.right - 1, (to.top + to.bottom) / 2, { steps: suite.selectionSteps })
  await page.mouse.up()
  await expect(markButton(page)).toHaveCount(0)

  await page.mouse.click(from.left + 1, (from.top + from.bottom) / 2)
  await expect(markButton(page)).toHaveCount(0)

  await dragSelection(page, "before", 0, 43)
  await markButton(page).click()
  const form = draftForm(page)
  await expect(form).toBeVisible()
  await expect(form).toHaveAttribute("data-passage-side", "before")
  await expect(form).toHaveAttribute("data-passage-start", "0")

  const sideToggle = page.getByRole("button", { name: "Egymás mellett" })
  const combinedToggle = page.getByRole("button", { name: "Egyben" })
  await expect(sideToggle).toHaveAttribute("aria-disabled", "true")
  await expect(combinedToggle).toHaveAttribute("aria-disabled", "true")
  await expect(combinedToggle).toHaveCSS("opacity", "0.5")

  await page.getByLabel("Mit látsz itt?").fill("Félkész megjegyzés")
  let reached = false
  for (let press = 0; press < 6; press += 1) {
    await page.keyboard.press("Shift+Tab")
    reached = await page.evaluate(
      () => document.activeElement?.getAttribute("data-slot") === "toggle-group-item"
    )
    if (reached) break
  }
  expect(reached).toBe(true)
  await expect(
    page.locator('[data-slot="toggle-group-item"]:focus')
  ).toHaveAttribute("aria-disabled", "true")

  await page.keyboard.press(" ")
  await expect(sideToggle).toHaveAttribute("aria-pressed", "true")
  await expect(combinedToggle).toHaveAttribute("aria-pressed", "false")
  await expect(form).toBeVisible()
  await expect(form).toHaveAttribute("data-passage-side", "before")
  await expect(form).toHaveAttribute("data-passage-start", "0")
  await expect(form).toHaveAttribute("data-passage-end", "43")
  await expect(page.getByLabel("Mit látsz itt?")).toHaveValue("Félkész megjegyzés")
})

fixtureTest("shows the exact combined hint with a saved passage mark, without highlight or mark control, and M opens nothing", async ({
  page,
  fixtureUrl,
}) => {
  await page.setViewportSize({ width: common.scenarios.desktopWidth, height: common.scenarios.desktopHeight })
  await openText(page, fixtureUrl)

  await dragSelection(page, "before", 0, 43)
  await markButton(page).click()
  await page.getByLabel("Mit látsz itt?").fill("Mentett jelölés.")
  await page.getByRole("button", { name: "Mentés" }).click()
  await expect(page.getByTestId("text-mark-row")).toHaveCount(2)

  await page.getByRole("button", { name: "Egyben" }).click()
  await expect(page.getByText(golden.hint, { exact: true })).toBeVisible()
  await expect(page.locator("mark")).toHaveCount(0)
  await expect(markButton(page)).toHaveCount(0)

  await page.getByTestId("text-workspace").click({ position: { x: 4, y: 4 } })
  await page.keyboard.press("Shift+ArrowRight")
  await page.keyboard.press("m")
  await expect(draftForm(page)).toHaveCount(0)
  await expect(markButton(page)).toHaveCount(0)
})

fixtureTest("edits an own text mark to a new note and deletes it through the real mark handlers while agent marks have no control", async ({
  page,
  fixtureUrl,
}) => {
  await page.setViewportSize({ width: common.scenarios.desktopWidth, height: common.scenarios.desktopHeight })
  await openText(page, fixtureUrl)

  const list = page.getByRole("list", { name: "Jelölések" })
  const agentRow = list.getByRole("listitem").filter({
    hasText: "Figyeld meg az ingyenes szállításra vonatkozó ígéretet.",
  })
  await expect(agentRow).toHaveCount(1)
  await expect(
    agentRow.getByRole("button", { name: /szerkesztése|törlése/ })
  ).toHaveCount(0)

  const ownNote = "Saját megjegyzés a szállítási díjhoz."
  await dragSelection(page, "before", 0, 43)
  await markButton(page).click()
  await draftForm(page).getByRole("textbox").fill(ownNote)
  await draftForm(page).getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(draftForm(page)).toHaveCount(0)
  const ownRow = list.getByRole("listitem").filter({ hasText: ownNote })
  await expect(ownRow).toHaveCount(1)
  const ownItem = ownRow.getByTestId("text-mark-row")
  await expect(ownItem).toHaveAttribute("data-mark-number", "2")
  const ownMarkId = await ownItem.getAttribute("data-mark-id")
  if (ownMarkId === null) throw new Error("missing own mark id")
  await expect(
    ownRow.getByRole("button", { name: "2. jelölés szerkesztése" })
  ).toBeVisible()
  await expect(
    ownRow.getByRole("button", { name: "2. jelölés törlése" })
  ).toBeVisible()
  const before = await storedMarkers(page)
  expect(before.map((mark) => mark.author)).toEqual(["agent", "user"])

  await ownRow.getByRole("button", { name: "2. jelölés szerkesztése" }).click()
  const editor = page.getByRole("textbox", { name: "A 2. jelölés szövege" })
  await expect(editor).toBeVisible()
  await expect(editor).toBeFocused()
  await expect(editor).toHaveValue(ownNote)

  const newNote = "Módosított megjegyzés a szállítási díjhoz."
  await editor.fill(newNote)
  await page.getByRole("button", { name: "Mentés" }).click()
  await expect(editor).toHaveCount(0)
  const editedRow = list.getByRole("listitem").filter({ hasText: newNote })
  await expect(editedRow).toHaveCount(1)
  const editedItem = editedRow.getByTestId("text-mark-row")
  await expect(editedItem).toHaveAttribute("data-mark-id", ownMarkId)
  await expect(editedItem).toHaveAttribute("data-passage-start", "0")
  await expect(editedItem).toHaveAttribute("data-passage-end", "43")

  const afterEdit = await storedMarkers(page)
  expect(afterEdit).toHaveLength(2)
  expect(afterEdit.find((mark) => mark.id === ownMarkId)).toEqual({
    id: ownMarkId,
    n: 2,
    author: "user",
    note: newNote,
    passage: {
      side: "before",
      start: 0,
      end: 43,
      quote: "A szállítás díja a rendelés értékétől függ.",
    },
  })

  await editedRow.getByRole("button", { name: "2. jelölés törlése" }).click()
  await expect(editedRow).toHaveCount(0)
  await expect(list.getByRole("listitem")).toHaveCount(1)
  await expect(agentRow).toHaveCount(1)
  await expect(
    agentRow.getByRole("button", { name: /szerkesztése|törlése/ })
  ).toHaveCount(0)
  const afterDelete = await storedMarkers(page)
  expect(afterDelete).toHaveLength(1)
  expect(afterDelete[0]?.id).toBe(before[0]?.id)
  expect(afterDelete[0]?.author).toBe("agent")
})

fixtureTest("shows the server refusal in a red toast and saves the retained draft on retry", async ({
  page,
  fixtureUrl,
}) => {
  await openText(page, fixtureUrl)
  const { side, start, end, quote } = golden.selection
  await dragSelection(page, side, start, end)
  await markButton(page).click()
  const form = draftForm(page)
  const noteField = form.getByRole("textbox")
  const save = form.getByRole("button", { name: "Mentés", exact: true })
  await noteField.fill("   ")
  await expect(save).toBeDisabled()

  const decodeRequest = Schema.decodeUnknownSync(SaveMarkRequest)
  const savePath = new RegExp(reviewsRoutes.saveMark.replace(":reviewId", "[^/]+") + "$", "u")
  await page.route(savePath, async (route) => {
    const request = decodeRequest(route.request().postDataJSON())
    if (!request.passage) throw new Error("Missing passage in save request")
    const response = await route.fetch({
      postData: { ...request, passage: { ...request.passage, end: start } },
    })
    expect(response.status()).toBe(409)
    expect(await response.json()).toEqual({ _tag: "Refused", reason: "kind" })
    await route.fulfill({ response })
  }, { times: 1 })

  const note = "Ezt a megjegyzést szeretném menteni.\nA pontos szöveg maradjon meg."
  await noteField.fill(note)
  await save.click()
  const toast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(toast).toBeVisible()
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("Ehhez a tételhez ez a művelet nem használható.")
  await expect(toast.locator('[data-slot="toast-icon"] svg')).toHaveClass(/text-destructive/u)
  await expect(noteField).toHaveValue(note)
  await expect(form).toHaveAttribute("data-passage-quote", quote)
  await expect(save).toBeEnabled()
  expect((await storedMarkers(page)).map(({ author }) => author)).toEqual(["agent"])
  await mkdir(saveEvidenceFolder, { recursive: true })
  await page.screenshot({ path: join(saveEvidenceFolder, "text-mark-refused.png") })

  await save.click()
  await expect(form).toHaveCount(0)
  const ownRow = page.getByTestId("text-mark-row").filter({ hasText: note })
  await expect(ownRow).toHaveCount(1)
  expect(await ownRow.getByText(note, { exact: true }).textContent()).toBe(note)
  const own = (await storedMarkers(page)).filter(({ author }) => author === "user")
  expect(own).toHaveLength(1)
  expect(own[0]).toMatchObject({ note, passage: { side, start, end, quote } })
})
