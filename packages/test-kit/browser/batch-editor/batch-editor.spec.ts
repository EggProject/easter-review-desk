import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { seededDraftNote } from "./fixture-source.ts"

const evidenceFolder = fileURLToPath(
  new URL("../../../../docs/evidence/issue-50/", import.meta.url)
)

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  return typeof entries.find(([key]) => key === "url")?.[1] === "string"
}

let service: StartedService | undefined
let baseUrl: string

test.beforeAll(async () => {
  service = await startService(
    "packages/test-kit/browser/batch-editor/serve.ts"
  )
  if (!isServeLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  baseUrl = service.line.url
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openBatch(page: Page, reviewId: string): Promise<void> {
  page.on("pageerror", (err) => {
    console.error("PAGEERROR:", err)
  })
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error("CONSOLE ERROR:", msg.text())
  })
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto(`${baseUrl}/?review=${encodeURIComponent(reviewId)}`)
  await page.waitForSelector(
    `[data-testid="fixture-screen"][data-review-id="${reviewId}"]`,
    { timeout: 5000 }
  )
  await expect(page.getByTestId("fixture-editor")).toBeVisible()
}

interface Positions {
  list: number
  editor: number
  panel: number
  page: number
}

async function positions(page: Page): Promise<Positions> {
  return page.evaluate(() => {
    const top = (element: Element | null) => {
      const viewport = element?.closest("[data-slot='scroll-area-viewport']")
      return viewport instanceof HTMLElement ? viewport.scrollTop : -1
    }
    const listViewport = document.querySelector(
      "[data-batch-list] [data-slot='scroll-area-viewport']"
    )
    return {
      list: listViewport instanceof HTMLElement ? listViewport.scrollTop : -1,
      editor: top(document.querySelector("[data-batch-detail]")),
      panel: top(document.querySelector("[data-testid='fixture-batch-panel']")),
      page: top(document.querySelector("[data-testid='fixture-screen']")),
    }
  })
}

async function overflows(
  page: Page
): Promise<{ list: boolean; editor: boolean; panel: boolean; page: boolean }> {
  return page.evaluate(() => {
    const tall = (viewport: Element | null) =>
      viewport instanceof HTMLElement &&
      viewport.scrollHeight > viewport.clientHeight
    const listViewport = document.querySelector(
      "[data-batch-list] [data-slot='scroll-area-viewport']"
    )
    const editorViewport = document
      .querySelector("[data-batch-detail]")
      ?.closest("[data-slot='scroll-area-viewport']")
    const panelViewport = document
      .querySelector("[data-testid='fixture-batch-panel']")
      ?.closest("[data-slot='scroll-area-viewport']")
    const pageViewport = document
      .querySelector("[data-testid='fixture-screen']")
      ?.closest("[data-slot='scroll-area-viewport']")
    return {
      list: tall(listViewport),
      editor: tall(editorViewport ?? null),
      panel: tall(panelViewport ?? null),
      page: tall(pageViewport ?? null),
    }
  })
}

const areaSpots: Record<"list" | "editor" | "panel", string> = {
  list: "[data-batch-list]",
  editor: "[data-batch-editor]",
  panel: "[data-testid='fixture-batch-panel']",
}

async function scrollPart(
  page: Page,
  part: keyof typeof areaSpots
): Promise<void> {
  await page.locator(areaSpots[part]).first().hover()
  await page.mouse.wheel(0, 240)
}

async function drawMark(page: Page): Promise<void> {
  const box = await page.locator("[data-batch-detail] img").first().boundingBox()
  expect(box).toBeTruthy()
  if (!box) return
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(
    box.x + box.width * 0.55,
    box.y + box.height * 0.55,
    { steps: 4 }
  )
  await page.mouse.up()
}

test("scrolls the list, the editor and the right test block separately at 1400 x 1300", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 1300 })
  await openBatch(page, "r-admin-batch")

  // The preloaded long draft note makes the editor content taller than its column.
  await expect
    .poll(async () => await overflows(page))
    .toEqual({
      list: true,
      editor: true,
      panel: true,
      page: false,
    })
  await page.screenshot({ path: join(evidenceFolder, "batch-columns.png") })

  const before = await positions(page)
  await scrollPart(page, "list")
  await expect
    .poll(async () => (await positions(page)).list)
    .toBeGreaterThan(before.list)
  const afterList = await positions(page)
  expect(afterList.editor).toBe(before.editor)
  expect(afterList.panel).toBe(before.panel)
  expect(afterList.page).toBe(0)

  await scrollPart(page, "editor")
  await expect
    .poll(async () => (await positions(page)).editor)
    .toBeGreaterThan(afterList.editor)
  const afterEditor = await positions(page)
  expect(afterEditor.list).toBe(afterList.list)
  expect(afterEditor.panel).toBe(afterList.panel)
  expect(afterEditor.page).toBe(0)

  await scrollPart(page, "panel")
  await expect
    .poll(async () => (await positions(page)).panel)
    .toBeGreaterThan(afterEditor.panel)
  const afterPanel = await positions(page)
  expect(afterPanel.list).toBe(afterEditor.list)
  expect(afterPanel.editor).toBe(afterEditor.editor)
  expect(afterPanel.page).toBe(0)
})

test("keeps the three scrollers at 900 and stacks the parts under one page scroll at 899 and 800", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await openBatch(page, "r-admin-batch")
  await expect
    .poll(async () => await overflows(page))
    .toEqual({
      list: true,
      editor: true,
      panel: true,
      page: false,
    })
  expect((await positions(page)).page).toBe(0)

  for (const width of [899, 800]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.getByTestId("fixture-editor")).toBeVisible()
    await expect
      .poll(async () => (await overflows(page)).page)
      .toBe(true)
    const editorBox = await page
      .getByTestId("fixture-editor")
      .boundingBox()
    const listBox = await page.locator("[data-batch-list]").boundingBox()
    const panelBox = await page
      .getByTestId("fixture-batch-panel")
      .boundingBox()
    expect(editorBox && listBox && panelBox).toBeTruthy()
    if (!editorBox || !listBox || !panelBox) continue

    expect(editorBox.y).toBeLessThan(listBox.y)
    expect(editorBox.y).toBeLessThan(panelBox.y)

    // The header brings the one page scroll back to the top.
    const back = page.getByRole("button", { name: "Vissza" })
    await back.scrollIntoViewIfNeeded()
    await back.focus()
    await expect.poll(async () => (await positions(page)).page).toBe(0)

    if (width === 899) {
      await page.screenshot({ path: join(evidenceFolder, "batch-stacked.png") })
    }

    const before = await positions(page)
    await page.keyboard.press("PageDown")
    await expect
      .poll(async () => (await positions(page)).page)
      .toBeGreaterThan(before.page)
    const after = await positions(page)
    expect(after.editor).toBe(before.editor)
    expect(after.list).toBe(before.list)
    expect(after.panel).toBe(before.panel)
  }
})

test("shows the open pictures, the width filter, the selection state and the progress of the prototype", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 1300 })
  await openBatch(page, "r-admin-batch")

  // The seeded draft holds the editor: the filter and the selection are disabled.
  await expect(
    page.getByRole("group", { name: "Képszélesség" })
  ).toBeVisible()
  const mind = page.getByRole("button", { name: "Mind", exact: true })
  const narrow = page.getByRole("button", { name: "390 px", exact: true })
  const wide = page.getByRole("button", { name: "1440 px", exact: true })
  await expect(mind).toBeDisabled()
  await expect(narrow).toBeDisabled()
  await expect(page.getByRole("button", { name: "Rendben", exact: true })).toBeDisabled()

  await page.getByRole("button", { name: "Mégse" }).click()
  await expect(mind).toBeEnabled()
  await expect(narrow).toBeEnabled()
  await expect(wide).toBeEnabled()

  await expect(page.getByText("4 / 26 átnézve, 0 változtatás")).toBeVisible()
  const cards = page.locator("[data-batch-list] [data-slot='card']")
  await expect(cards).toHaveCount(22)
  const list = page.locator("[data-batch-list]")
  await expect(list.getByText("Termék szerkesztése")).toHaveCount(2)
  await expect(list.getByText("Vezérlőpult")).toHaveCount(0)

  const firstSelected = page.getByRole("button", {
    name: "Termék szerkesztése, 390 px kiválasztása",
  })
  await expect(firstSelected).toHaveAttribute("aria-current", "true")
  await page
    .getByRole("button", { name: "Rendelések, 390 px kiválasztása" })
    .click()
  await expect(page.getByTestId("fixture-editor")).toHaveAttribute(
    "data-frame-id",
    "f-orders-390"
  )
  await expect(
    page.getByRole("button", { name: "Rendelések, 390 px kiválasztása" })
  ).toHaveAttribute("aria-current", "true")
  await expect(firstSelected).not.toHaveAttribute("aria-current")

  await narrow.click()
  await expect(cards).toHaveCount(11)
  await wide.click()
  await expect(cards).toHaveCount(11)
  await mind.click()
  await expect(cards).toHaveCount(22)

  // A desk update that drops the 390 pictures leaves the 390 filter with no picture: the empty list.
  await narrow.click()
  await page.getByRole("button", { name: "A 390 képek újrakészültek" }).click()
  await expect(page.getByText("Nincs megjeleníthető kép")).toBeVisible()
  await expect(page.getByTestId("fixture-editor")).toHaveCount(0)
  await mind.click()
  await expect(cards).toHaveCount(11)
  await expect(page.getByTestId("fixture-editor")).toHaveAttribute(
    "data-frame-id",
    "f-product-edit-1440"
  )
})

test("steps with the arrows between the filtered pictures and hides the chrome in full window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 1300 })
  await openBatch(page, "r-admin-batch")
  await page.getByRole("button", { name: "Mégse" }).click()

  const editor = page.getByTestId("fixture-editor")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")

  // The filter steps within its own pictures only. A focused control keeps the arrows,
  // so the click lands on the editor first.
  await page.getByRole("button", { name: "1440 px", exact: true }).click()
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-orders-1440")

  await page.getByRole("button", { name: "Mind", exact: true }).click()
  await editor.locator("h2").first().click()
  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await editor.locator("h2").first().click()
  await expect(page.getByRole("group", { name: "Képszélesség" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Mind", exact: true })).toHaveCount(0)
  await expect(page.getByText("4 / 26 átnézve, 0 változtatás")).toHaveCount(0)
  await expect(page.locator("[data-batch-list]")).toHaveCount(0)
  const panelCovered = await page.evaluate(() => {
    const panel = document.querySelector("[data-testid='fixture-batch-panel']")
    const maximized = document
      .querySelector("[data-batch-detail]")
      ?.closest(".fixed")
    if (!panel || !maximized) return false
    const box = panel.getBoundingClientRect()
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2
    )
    return hit !== null && maximized.contains(hit)
  })
  expect(panelCovered).toBe(true)

  // The editor keeps its picture, buttons, marks and note field in full window.
  await expect(editor).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Rendben", exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Változtatni", exact: true })
  ).toBeVisible()
  await expect(page.getByRole("heading", { name: "Jelölések" })).toBeVisible()
  await expect(page.getByText("Ehhez a képhez nincs jelölés")).toBeVisible()
  await expect(page.getByLabel("Megjegyzés az egész képhez")).toBeVisible()

  // The arrows step in full window too, and the picture keeps its made width.
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-orders-390")
  const narrowBox = await page
    .locator("[data-batch-detail] img")
    .first()
    .boundingBox()
  expect(narrowBox?.width).toBe(390)
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  const wideBox = await page
    .locator("[data-batch-detail] img")
    .first()
    .boundingBox()
  expect(wideBox?.width).toBe(1352)

  await page.screenshot({ path: join(evidenceFolder, "batch-full.png") })

  // Escape restores the normal layout with the same picture selected.
  await page.keyboard.press("Escape")
  await expect(editor).toHaveAttribute("data-maximized", "false")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(page.getByRole("group", { name: "Képszélesség" })).toBeVisible()
  await expect(page.getByText("4 / 26 átnézve, 0 változtatás")).toBeVisible()
  await expect(page.locator("[data-batch-list]")).toBeVisible()
})

test("keeps the selected picture and the half-written mark through full window toggles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 1300 })
  await openBatch(page, "r-admin-batch")

  // The seeded draft holds the first open picture: neither arrow moves away.
  const editor = page.getByTestId("fixture-editor")
  const note = page.getByLabel("Mit látsz itt?")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(note).toHaveValue(seededDraftNote)
  await page.getByTestId("fixture-editor").locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")

  await drawMark(page)
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")

  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(note).toHaveValue(seededDraftNote)

  // While the draft is open, neither arrow selects another picture in full window either.
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")

  await page
    .getByRole("button", { name: "Kilépés a teljes képernyőből" })
    .click()
  await expect(editor).toHaveAttribute("data-maximized", "false")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(note).toHaveValue(seededDraftNote)

  // In full window the first Esc ends the draft, the second leaves the full window.
  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await page.keyboard.press("Escape")
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await expect(page.locator("[data-mark-draft]")).toHaveCount(0)
  await expect(page.getByLabel("Mit látsz itt?")).toHaveCount(0)
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await page.keyboard.press("Escape")
  await expect(editor).toHaveAttribute("data-maximized", "false")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute(
    "data-review-id",
    "r-admin-batch"
  )

  // The programmatic focus draws no outline around the picture detail.
  const outline = await page.evaluate(() => {
    const detail = document.querySelector("[data-batch-detail]")
    if (!(detail instanceof HTMLElement)) return "missing"
    detail.focus()
    return getComputedStyle(detail).outlineStyle
  })
  expect(outline).toBe("none")

  // The boundary arrows keep the selection in place.
  await page
    .locator("[data-batch-list] [data-slot='card']")
    .first()
    .getByRole("button")
    .click()
  const firstId = await editor.getAttribute("data-frame-id")
  expect(firstId).toBeTruthy()
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", firstId ?? "")

  await page
    .locator("[data-batch-list] [data-slot='card']")
    .last()
    .getByRole("button")
    .click()
  const lastId = await editor.getAttribute("data-frame-id")
  expect(lastId).toBeTruthy()
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", lastId ?? "")

  // A clean editor steps to the neighbour with the arrows.
  await page.keyboard.press("ArrowLeft")
  await expect(editor).not.toHaveAttribute("data-frame-id", lastId ?? "")
})

test("the preloaded editor draft keeps its picture and text and the right test block stays identifiable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 1300 })
  await openBatch(page, "r-admin-batch")

  const panel = page.getByTestId("fixture-batch-panel")
  await expect(panel).toBeVisible()
  await expect(panel.getByRole("heading", { name: "Jobb oldali teszttartalom" })).toBeVisible()

  const editor = page.getByTestId("fixture-editor")
  const note = page.getByLabel("Mit látsz itt?")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(note).toHaveValue(seededDraftNote)
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(note).toHaveValue(seededDraftNote)

  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(note).toHaveValue(seededDraftNote)
  await page.getByRole("button", { name: "Kilépés a teljes képernyőből" }).click()
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(note).toHaveValue(seededDraftNote)

  // A clean editor steps to the neighbouring picture with the arrows.
  await page.getByRole("button", { name: "Mégse" }).click()
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  // Reopened, the draft belongs to the newly selected picture.
  await page.getByRole("button", { name: "Változtatni", exact: true }).click()
  await expect(page.getByLabel("Mit látsz itt?")).toHaveValue("")
  await expect(page.getByRole("button", { name: "Rendben", exact: true })).toBeDisabled()
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
})
