import { rendered, matches } from "../../src/browser/rendered.ts"
import { config as shared } from "../../src/config.ts"
import { suite as scenario } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { seededDraftNote } from "./fixture-source.ts"

const evidenceFolder = fileURLToPath(
  new URL(`../../../../docs/evidence/${scenario.evidence}/`, import.meta.url)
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
  await page.emulateMedia({ colorScheme: shared.rendering.colorScheme })
  await page.goto(`${baseUrl}/?review=${encodeURIComponent(reviewId)}`)
  await page.waitForSelector(
    `[data-testid="fixture-screen"][data-review-id="${reviewId}"]`
  )
  await expect(page.getByTestId("fixture-editor")).toBeVisible()
}

// The picture heading sits inside the editor's own scroller, and it is the editor's role based handle.
// Its name is the page and the width of whichever picture the editor shows.
function editorHeading(page: Page): Locator {
  return page.getByRole("heading", { name: /^.+ · \d+ px$/ })
}

interface Positions {
  list: number
  editor: number
  panel: number
  page: number
}

async function positions(page: Page): Promise<Positions> {
  // One callback reads all four scrollers, so a reading never mixes two moments of a scroll.
  return editorHeading(page).evaluate((heading) => {
    const top = (element: Element | null) => {
      const viewport = element?.closest("[data-slot='scroll-area-viewport']")
      return viewport instanceof HTMLElement ? viewport.scrollTop : -1
    }
    const listViewport = document.querySelector(
      "[data-batch-list] [data-slot='scroll-area-viewport']"
    )
    return {
      list: listViewport instanceof HTMLElement ? listViewport.scrollTop : -1,
      editor: top(heading),
      panel: top(document.querySelector("[data-testid='fixture-batch-panel']")),
      page: top(document.querySelector("[data-testid='fixture-screen']")),
    }
  })
}

async function overflows(
  page: Page
): Promise<{ list: boolean; editor: boolean; panel: boolean; page: boolean }> {
  // One callback reads all four scrollers, so a reading never mixes the two sides of a resize.
  return editorHeading(page).evaluate((heading) => {
    const tall = (viewport: Element | null | undefined) =>
      viewport instanceof HTMLElement &&
      viewport.scrollHeight > viewport.clientHeight
    const listViewport = document.querySelector(
      "[data-batch-list] [data-slot='scroll-area-viewport']"
    )
    const panelViewport = document
      .querySelector("[data-testid='fixture-batch-panel']")
      ?.closest("[data-slot='scroll-area-viewport']")
    const pageViewport = document
      .querySelector("[data-testid='fixture-screen']")
      ?.closest("[data-slot='scroll-area-viewport']")
    return {
      list: tall(listViewport),
      editor: tall(heading.closest("[data-slot='scroll-area-viewport']")),
      panel: tall(panelViewport),
      page: tall(pageViewport),
    }
  })
}

const areaSpots: Record<"list" | "editor" | "panel", (page: Page) => Locator> = {
  list: (page) => page.locator("[data-batch-list]").first(),
  // The seeded draft focuses the note, so the heading itself can sit above the fold of its scroller;
  // the scroller around it is always on screen, and the wheel goes to it.
  editor: (page) =>
    editorHeading(page).locator(
      "xpath=ancestor::*[@data-slot='scroll-area-viewport'][1]"
    ),
  panel: (page) => page.locator("[data-testid='fixture-batch-panel']").first(),
}

async function scrollPart(
  page: Page,
  part: keyof typeof areaSpots
): Promise<void> {
  // The hover must not scroll: the case measures the scroller that a scroll would move.
  await areaSpots[part](page).hover({ scroll: "none" })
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
    { steps: shared.scenarios.interactionSteps }
  )
  await page.mouse.up()
}

async function wheelIndependent(page: Page): Promise<void> {
  const before = await positions(page)
  await scrollPart(page, "list")
  expect(await rendered(page, async () => (await positions(page)).list, value => value > before.list))
    .toBeGreaterThan(before.list)
  const afterList = await positions(page)
  expect(afterList.editor).toBe(before.editor)
  expect(afterList.panel).toBe(before.panel)
  expect(afterList.page).toBe(0)

  await scrollPart(page, "editor")
  expect(await rendered(page, async () => (await positions(page)).editor, value => value > afterList.editor))
    .toBeGreaterThan(afterList.editor)
  const afterEditor = await positions(page)
  expect(afterEditor.list).toBe(afterList.list)
  expect(afterEditor.panel).toBe(afterList.panel)
  expect(afterEditor.page).toBe(0)

  await scrollPart(page, "panel")
  expect(await rendered(page, async () => (await positions(page)).panel, value => value > afterEditor.panel))
    .toBeGreaterThan(afterEditor.panel)
  const afterPanel = await positions(page)
  expect(afterPanel.list).toBe(afterEditor.list)
  expect(afterPanel.editor).toBe(afterEditor.editor)
  expect(afterPanel.page).toBe(0)
}

async function scrollPageToTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    const viewport = document
      .querySelector("[data-testid='fixture-screen']")
      ?.closest("[data-slot='scroll-area-viewport']")
    if (viewport instanceof HTMLElement) viewport.scrollTop = 0
  })
  expect(await rendered(page, async () => (await positions(page)).page, matches(0))).toBe(0)
}

test("scrolls the list, the editor and the right test block separately at 1400 x 1300", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.tallHeight })
  await openBatch(page, "r-admin-batch")

  // The preloaded long draft note makes the editor content taller than its column.
  expect(await rendered(page, async () => await overflows(page), matches({
      list: true,
      editor: true,
      panel: true,
      page: false,
    })))
    .toEqual({
      list: true,
      editor: true,
      panel: true,
      page: false,
    })
  await page.screenshot({ path: join(evidenceFolder, "batch-columns.png") })

  await wheelIndependent(page)
})

test("keeps the three scrollers at 900 and stacks the parts under one page scroll at 899 and 800", async ({
  page,
}) => {
  await page.setViewportSize({ width: scenario.stackedWidth, height: scenario.stackedHeight })
  await openBatch(page, "r-admin-batch")
  expect(await rendered(page, async () => await overflows(page), matches({
      list: true,
      editor: true,
      panel: true,
      page: false,
    })))
    .toEqual({
      list: true,
      editor: true,
      panel: true,
      page: false,
    })
  expect((await positions(page)).page).toBe(0)
  await wheelIndependent(page)

  for (const width of [899, 800]) {
    await page.setViewportSize({ width, height: scenario.stackedHeight })
    await expect(page.getByTestId("fixture-editor")).toBeVisible()
    expect(await rendered(page, async () => await overflows(page), matches({
        list: false,
        editor: false,
        panel: false,
        page: true,
      })))
      .toEqual({
        list: false,
        editor: false,
        panel: false,
        page: true,
      })

    const editorBox = await page
      .getByTestId("fixture-editor")
      .boundingBox()
    const listBox = await page.locator("[data-batch-list]").boundingBox()
    const listViewportBox = await page
      .locator("[data-batch-list] [data-slot='scroll-area-viewport']")
      .boundingBox()
    const panelBox = await page
      .getByTestId("fixture-batch-panel")
      .boundingBox()
    expect(editorBox && listBox && listViewportBox && panelBox).toBeTruthy()
    if (!editorBox || !listBox || !listViewportBox || !panelBox) continue

    // Stacked without overlap: editor first, then list (including its viewport), then right panel.
    expect(editorBox.y + editorBox.height).toBeLessThanOrEqual(listBox.y + 1)
    expect(listBox.y + listBox.height).toBeLessThanOrEqual(panelBox.y + 1)
    expect(listViewportBox.y + listViewportBox.height).toBeLessThanOrEqual(
      panelBox.y + 1
    )

    await scrollPageToTop(page)

    if (width === 899) {
      await page.screenshot({ path: join(evidenceFolder, "batch-stacked.png") })
    }

    for (const part of ["editor", "list", "panel"] as const) {
      await scrollPageToTop(page)
      const locator = areaSpots[part](page)
      await locator.evaluate((target) => {
        const viewport = document
          .querySelector("[data-testid='fixture-screen']")
          ?.closest("[data-slot='scroll-area-viewport']")
        if (!(viewport instanceof HTMLElement)) return
        const targetRect = target.getBoundingClientRect()
        const viewportRect = viewport.getBoundingClientRect()
        viewport.scrollTop += targetRect.top - viewportRect.top
      })
      const before = await positions(page)
      const box = await locator.boundingBox()
      expect(box).toBeTruthy()
      if (!box) continue
      await page.mouse.move(
        box.x + Math.min(box.width / 2, 120),
        Math.max(0, box.y) + Math.min(box.height / 2, 120)
      )
      await page.mouse.wheel(0, 240)
      expect(await rendered(page, async () => (await positions(page)).page, value => value > before.page))
        .toBeGreaterThan(before.page)
      const after = await positions(page)
      expect(after.editor).toBe(0)
      expect(after.list).toBe(0)
      expect(after.panel).toBe(0)
    }
  }
})

async function listCardDetails(
  page: Page
): Promise<{ widthText: string | null; label: string | null }[]> {
  return page
    .locator("[data-batch-list] [data-slot='card']")
    .evaluateAll((cards) =>
      cards.map((card) => ({
        widthText:
          card.querySelector("[data-slot='card-description']")?.textContent ??
          null,
        label:
          card.querySelector("button")?.getAttribute("aria-label") ?? null,
      }))
    )
}

test("shows the open pictures, the width filter, the selection state and the progress of the prototype", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.tallHeight })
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
  await expect(
    page.getByRole("button", { name: "Rendben", exact: true })
  ).toBeDisabled()

  const firstSelected = page.getByRole("button", {
    name: "Termék szerkesztése, 390 px kiválasztása",
  })
  const ordersNarrow = page.getByRole("button", {
    name: "Rendelések, 390 px kiválasztása",
  })
  await expect(firstSelected).toBeEnabled()
  await expect(ordersNarrow).toBeDisabled()

  await page.getByRole("button", { name: "Mégse" }).click()
  await expect(mind).toBeEnabled()
  await expect(narrow).toBeEnabled()
  await expect(wide).toBeEnabled()
  await expect(ordersNarrow).toBeEnabled()

  const progressText = "4 / 26 átnézve, 0 változtatás"
  await expect(page.getByText(progressText)).toBeVisible()
  await expect(mind).toHaveAttribute("aria-pressed", "true")
  await expect(narrow).toHaveAttribute("aria-pressed", "false")
  await expect(wide).toHaveAttribute("aria-pressed", "false")

  const cards = page.locator("[data-batch-list] [data-slot='card']")
  await expect(cards).toHaveCount(22)
  const list = page.locator("[data-batch-list]")
  await expect(list.getByText("Termék szerkesztése")).toHaveCount(2)
  await expect(list.getByText("Vezérlőpult")).toHaveCount(0)

  await expect(firstSelected).toHaveAttribute("aria-current", "true")
  const selectedBg = await firstSelected.evaluate(
    (el) => getComputedStyle(el).backgroundColor
  )
  const unselectedBg = await ordersNarrow.evaluate(
    (el) => getComputedStyle(el).backgroundColor
  )
  expect(selectedBg).not.toBe(unselectedBg)

  await ordersNarrow.click()
  await page.mouse.move(0, 0)
  await expect(page.getByTestId("fixture-editor")).toHaveAttribute(
    "data-frame-id",
    "f-orders-390"
  )
  await expect(ordersNarrow).toHaveAttribute("aria-current", "true")
  await expect(firstSelected).not.toHaveAttribute("aria-current")
  expect(await rendered(ordersNarrow, () =>
      ordersNarrow.evaluate((el) => getComputedStyle(el).backgroundColor), matches(selectedBg)))
    .toBe(selectedBg)
  expect(await rendered(firstSelected, () =>
      firstSelected.evaluate((el) => getComputedStyle(el).backgroundColor), matches(unselectedBg)))
    .toBe(unselectedBg)

  await narrow.click()
  await expect(narrow).toHaveAttribute("aria-pressed", "true")
  await expect(mind).toHaveAttribute("aria-pressed", "false")
  await expect(wide).toHaveAttribute("aria-pressed", "false")
  await expect(cards).toHaveCount(11)
  const narrowCards = await listCardDetails(page)
  expect(narrowCards.every((item) => item.widthText === "390 px")).toBe(true)
  expect(narrowCards.map((item) => item.label)).toContain(
    "Termék szerkesztése, 390 px kiválasztása"
  )
  expect(narrowCards.map((item) => item.label)).toContain(
    "Rendelések, 390 px kiválasztása"
  )
  await expect(page.getByText(progressText)).toBeVisible()

  await wide.click()
  await expect(wide).toHaveAttribute("aria-pressed", "true")
  await expect(mind).toHaveAttribute("aria-pressed", "false")
  await expect(narrow).toHaveAttribute("aria-pressed", "false")
  await expect(cards).toHaveCount(11)
  const wideCards = await listCardDetails(page)
  expect(wideCards.every((item) => item.widthText === "1440 px")).toBe(true)
  expect(wideCards.map((item) => item.label)).toContain(
    "Termék szerkesztése, 1440 px kiválasztása"
  )
  expect(wideCards.map((item) => item.label)).toContain(
    "Rendelések, 1440 px kiválasztása"
  )
  await expect(page.getByText(progressText)).toBeVisible()

  await mind.click()
  await expect(mind).toHaveAttribute("aria-pressed", "true")
  await expect(cards).toHaveCount(22)
  await expect(page.getByText(progressText)).toBeVisible()

  // A verdict update keeps the active decided card in the list until selection moves.
  await ordersNarrow.click()
  await page.mouse.move(0, 0)
  await expect(page.getByTestId("fixture-editor")).toHaveAttribute(
    "data-frame-id",
    "f-orders-390"
  )
  await page.getByRole("button", { name: "Rendelések 390 jóváhagyása" }).click()
  await expect(page.getByTestId("fixture-editor")).toHaveAttribute(
    "data-frame-id",
    "f-orders-390"
  )
  await expect(cards).toHaveCount(22)
  await expect(ordersNarrow).toHaveAttribute("aria-current", "true")
  await expect(
    cards.filter({ has: ordersNarrow }).getByText("Rendben")
  ).toBeVisible()
  await expect(page.getByText("5 / 26 átnézve, 0 változtatás")).toBeVisible()

  await firstSelected.click()
  await expect(page.getByTestId("fixture-editor")).toHaveAttribute(
    "data-frame-id",
    "f-product-edit-390"
  )
  await expect(cards).toHaveCount(21)
  await expect(ordersNarrow).toHaveCount(0)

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
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.tallHeight })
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
  const panel = page.getByTestId("fixture-batch-panel")
  await scrollPart(page, "panel")
  expect(await rendered(page, async () => (await positions(page)).panel, value => value > 0))
    .toBeGreaterThan(0)
  const panelScrollBefore = (await positions(page)).panel
  const panelBoxBefore = await panel.boundingBox()
  await editor.locator("h2").first().click()
  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await expect(page.locator("[data-batch-detail]")).toBeFocused()
  await expect(page.getByRole("group", { name: "Képszélesség" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Mind", exact: true })).toHaveCount(0)
  await expect(page.getByText("4 / 26 átnézve, 0 változtatás")).toHaveCount(0)
  await expect(page.locator("[data-batch-list]")).toHaveCount(0)

  await expect(panel).toBeHidden()
  await expect(
    page.getByRole("button", { name: "A 390 képek újrakészültek" })
  ).toHaveCount(0)
  await expect(
    page.getByRole("heading", { name: "Jobb oldali teszttartalom" })
  ).toHaveCount(0)
  const panelFocusBlocked = await page.evaluate(() => {
    const button = document.querySelector(
      "[data-testid='fixture-batch-panel'] button"
    )
    if (!(button instanceof HTMLElement)) return false
    button.focus()
    return document.activeElement !== button
  })
  expect(panelFocusBlocked).toBe(true)

  // The editor keeps its picture, buttons, marks and note field in full window.
  await expect(editor).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Rendben", exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Változtatni", exact: true })
  ).toBeVisible()
  await expect(page.getByRole("heading", { name: "Jelölések" })).toBeVisible()
  await expect(page.getByLabel("Megjegyzés az egész képhez")).toBeVisible()

  // Immediately after full-window entry, arrows step without clicking into the editor.
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-orders-390")
  await expect(
    page.getByRole("button", { name: "1. jelölés, Rendelések, 390 px" })
  ).toBeVisible()
  await expect(page.getByText("Mentett jelölés a rendeléseken.")).toBeVisible()
  const narrowImg = await page
    .locator("[data-batch-detail] img")
    .first()
    .evaluate((el) =>
      el instanceof HTMLImageElement
        ? {
            src: el.getAttribute("src"),
            complete: el.complete,
            naturalWidth: el.naturalWidth,
            width: el.getBoundingClientRect().width,
          }
        : null
    )
  expect(narrowImg).toEqual({
    src: "/api/media/picture-30.svg",
    complete: true,
    naturalWidth: 390,
    width: 390,
  })

  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(
    page.getByRole("button", { name: /1\. jelölés/ })
  ).toHaveCount(0)
  await expect(page.getByText("Mentett jelölés a rendeléseken.")).toHaveCount(0)
  await expect(page.getByText("Ehhez a képhez nincs jelölés")).toBeVisible()
  const wideImg = await page
    .locator("[data-batch-detail] img")
    .first()
    .evaluate((el) =>
      el instanceof HTMLImageElement
        ? {
            src: el.getAttribute("src"),
            complete: el.complete,
            naturalWidth: el.naturalWidth,
            width: el.getBoundingClientRect().width,
          }
        : null
    )
  expect(wideImg).toEqual({
    src: "/api/media/picture-29.svg",
    complete: true,
    naturalWidth: 1440,
    width: 1352,
  })

  await page.screenshot({ path: join(evidenceFolder, "batch-full.png") })

  // Escape restores the normal layout and panel availability with the same picture selected.
  await page.keyboard.press("Escape")
  await expect(editor).toHaveAttribute("data-maximized", "false")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(page.getByRole("group", { name: "Képszélesség" })).toBeVisible()
  await expect(page.getByText("4 / 26 átnézve, 0 változtatás")).toBeVisible()
  await expect(page.locator("[data-batch-list]")).toBeVisible()
  await expect(panel).toBeVisible()
  await expect(
    page.getByRole("button", { name: "A 390 képek újrakészültek" })
  ).toBeEnabled()
  await expect(
    page.getByRole("heading", { name: "Jobb oldali teszttartalom" })
  ).toBeVisible()
  expect((await positions(page)).panel).toBe(panelScrollBefore)
  expect(await panel.boundingBox()).toEqual(panelBoxBefore)
})

test("keeps the selected picture and the half-written mark through full window toggles", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.tallHeight })
  await openBatch(page, "r-admin-batch")

  // The seeded draft holds the first open picture: ArrowRight leaves it in place.
  const editor = page.getByTestId("fixture-editor")
  const note = page.getByLabel("Mit látsz itt?")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-390"
  )
  await expect(note).toHaveValue(seededDraftNote)
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")

  // Cancel the seeded draft and step to a middle frame with neighbours on both sides.
  await page.getByRole("button", { name: "Mégse" }).click()
  await expect(editor).toHaveAttribute("data-draft-frame-id", "")
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")

  await page.getByRole("button", { name: "Változtatni", exact: true }).click()
  await note.fill("Középső kép piszkozat")
  await drawMark(page)
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-1440"
  )

  // With neighbours on both sides, each arrow individually leaves the draft on its picture.
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")

  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-1440"
  )
  await expect(note).toHaveValue("Középső kép piszkozat")

  // While the draft is open, each arrow individually stays on the picture in full window too.
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")

  await page
    .getByRole("button", { name: "Kilépés a teljes képernyőből" })
    .click()
  await expect(editor).toHaveAttribute("data-maximized", "false")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-1440"
  )
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(note).toHaveValue("Középső kép piszkozat")

  // In full window the first Esc ends the draft, the second leaves the full window.
  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await page.keyboard.press("Escape")
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await expect(page.locator("[data-mark-draft]")).toHaveCount(0)
  await expect(page.getByLabel("Mit látsz itt?")).toHaveCount(0)
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(editor).toHaveAttribute("data-draft-frame-id", "")
  await page.keyboard.press("Escape")
  await expect(editor).toHaveAttribute("data-maximized", "false")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute(
    "data-review-id",
    "r-admin-batch"
  )

  // Trigger a selection action, verify the detail receives programmatic focus, then check its outline.
  await page
    .locator("[data-batch-list] [data-slot='card']")
    .first()
    .getByRole("button")
    .click()
  const detail = page.locator("[data-batch-detail]")
  await expect(detail).toBeFocused()
  const outline = await detail.evaluate(
    (el) => getComputedStyle(el).outlineStyle
  )
  expect(outline).toBe("none")

  // The boundary arrows keep the selection in place.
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
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.tallHeight })
  await openBatch(page, "r-admin-batch")

  const panel = page.getByTestId("fixture-batch-panel")
  await expect(panel).toBeVisible()
  await expect(
    panel.getByRole("heading", { name: "Jobb oldali teszttartalom" })
  ).toBeVisible()

  const editor = page.getByTestId("fixture-editor")
  const note = page.getByLabel("Mit látsz itt?")
  await expect(editor).toHaveAttribute("data-maximized", "false")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-390"
  )
  await expect(note).toHaveValue(seededDraftNote)
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-390"
  )
  await expect(note).toHaveValue(seededDraftNote)

  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(editor).toHaveAttribute("data-maximized", "true")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-390"
  )
  await expect(note).toHaveValue(seededDraftNote)
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")

  await page
    .getByRole("button", { name: "Kilépés a teljes képernyőből" })
    .click()
  await expect(editor).toHaveAttribute("data-maximized", "false")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-390"
  )
  await expect(note).toHaveValue(seededDraftNote)

  // A clean editor steps to the neighbouring picture with the arrows.
  await page.getByRole("button", { name: "Mégse" }).click()
  await expect(editor).toHaveAttribute("data-draft-frame-id", "")
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  // Reopened, the draft belongs to the newly selected picture.
  await page.getByRole("button", { name: "Változtatni", exact: true }).click()
  await expect(editor).toHaveAttribute(
    "data-draft-frame-id",
    "f-product-edit-1440"
  )
  await expect(page.getByLabel("Mit látsz itt?")).toHaveValue("")
  await expect(
    page.getByRole("button", { name: "Rendben", exact: true })
  ).toBeDisabled()
  await editor.locator("h2").first().click()
  await page.keyboard.press("ArrowRight")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await page.keyboard.press("ArrowLeft")
  await expect(editor).toHaveAttribute("data-frame-id", "f-product-edit-1440")
})
