import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { goldenFile, isTextDiffGolden, type TextDiffGolden } from "./golden.ts"

const evidenceFolder = fileURLToPath(
  new URL("../../../../docs/evidence/issue-48/", import.meta.url)
)

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  return typeof entries.find(([key]) => key === "url")?.[1] === "string"
}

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

let service: StartedService | undefined
let baseUrl: string
let golden: TextDiffGolden

test.beforeAll(async () => {
  service = await startService("packages/test-kit/browser/text-diff/serve.ts")
  if (!isServeLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  baseUrl = service.line.url
  const value: unknown = JSON.parse(await readFile(goldenFile, "utf8"))
  if (!isTextDiffGolden(value)) throw new Error("the text diff golden is invalid")
  golden = value
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openText(page: Page, query = ""): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto(`${baseUrl}/?review=r-shipping-text${query}`)
  await page.waitForSelector('[data-testid="text-workspace"]', { timeout: 15000 })
}

async function charBox(page: Page, side: Side, index: number): Promise<CharBox> {
  const box = await page.evaluate(
    ({ side, index }) => {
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

async function dragSelection(
  page: Page,
  side: Side,
  start: number,
  end: number
): Promise<void> {
  const from = await charBox(page, side, start)
  const to = await charBox(page, side, end - 1)
  await page.mouse.move(from.left + 1, (from.top + from.bottom) / 2)
  await page.mouse.down()
  await page.mouse.move(to.right - 1, (to.top + to.bottom) / 2, { steps: 10 })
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
  const centre = box.x + box.width / 2
  const targets = (selection.left + selection.right) / 2
  return box.y + box.height <= selection.top + 2 && Math.abs(centre - targets) <= 2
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
  const reviewId = await page
    .getByTestId("review-marks")
    .getAttribute("data-review-id")
  if (reviewId === null || reviewId === "") {
    throw new Error("missing fixture review id")
  }
  const response = await page.request.get(
    `${baseUrl}/fixture/state/${encodeURIComponent(reviewId)}`
  )
  expect(response.status()).toBe(200)
  return readStoredMarkers(await response.json())
}

test("matches the plan picture state at 1440 x 900: two columns, red removals, green additions and the first sentence selected", async ({
  page,
}) => {
  await page.setViewportSize({
    width: golden.viewport.width,
    height: golden.viewport.height,
  })
  await openText(page)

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

  await expect.poll(() => buttonOverSelection(page)).toBe(true)
})

test("shows red struck deletions and green additions inside their card at 1400 pixels, and the combined hint", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openText(page)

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

test("puts the Megjelölés button over a mouse selection, follows a Shift and arrow extension, and saves the exact offsets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openText(page)

  await dragSelection(page, "before", 0, 17)
  const button = markButton(page)
  await expect(button).toBeVisible()

  let presses = 0
  while (presses < 100) {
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

  await expect.poll(() => buttonOverSelection(page)).toBe(true)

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

test("opens the mark form from the M key on a second pass", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openText(page)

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

test("saves the trimmed quote beside an earlier mark number without its digits and shows the exact note", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openText(page)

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
  const mark = page.locator('mark[data-mark-ids~="m-r-shipping-text-3"]').first()
  await expect(mark).toBeVisible()
  const weight = await mark.evaluate(
    (element) => getComputedStyle(element).fontWeight
  )
  expect(weight).toBe("600")

  await saved.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(evidenceFolder, "text-saved.png") })
})

test("offers no mark control for a keyboard-only, cross-column or empty selection and keeps the dim view selector reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openText(page)

  await page.getByTestId("text-workspace").click({ position: { x: 4, y: 4 } })
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press("Shift+ArrowRight")
  }
  await expect(markButton(page)).toHaveCount(0)

  const from = await charBox(page, "before", 10)
  const to = await charBox(page, "after", 10)
  await page.mouse.move(from.left + 1, (from.top + from.bottom) / 2)
  await page.mouse.down()
  await page.mouse.move(to.right - 1, (to.top + to.bottom) / 2, { steps: 10 })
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

test("shows the exact combined hint with a saved passage mark, without highlight or mark control, and M opens nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openText(page)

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

test("edits an own text mark to a new note and deletes it through the real mark handlers while agent marks have no control", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openText(page, "&marks=server")

  const list = page.getByRole("list", { name: "Jelölések" })
  const agentRow = list.getByRole("listitem").filter({
    hasText: "Figyeld meg az ingyenes szállításra vonatkozó ígéretet.",
  })
  await expect(agentRow).toHaveCount(1)
  await expect(
    agentRow.getByRole("button", { name: /szerkesztése|törlése/ })
  ).toHaveCount(0)

  const ownNote = "Saját megjegyzés a szállítási díjhoz."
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
