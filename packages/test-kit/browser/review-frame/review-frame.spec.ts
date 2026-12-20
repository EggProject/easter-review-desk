import { config as shared } from "../../src/config.ts"
import { suite as scenario } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"
import { loadReferenceGolden } from "../app-routes/reference-golden.ts"
import { startService, type StartedService } from "../../src/browser/service.ts"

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
let backLabel: string

test.beforeAll(async () => {
  service = await startService("packages/test-kit/browser/review-frame/serve.ts")
  if (!isServeLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  baseUrl = service.line.url
  await mkdir(evidenceFolder, { recursive: true })
  backLabel = (await loadReferenceGolden()).inbox.itemBackLabel
})

test.afterAll(async () => {
  await service?.stop()
})

async function openReview(page: Page, reviewId: string): Promise<void> {
  page.on("pageerror", (err) => {
    console.error("PAGEERROR:", err)
  })
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error("CONSOLE ERROR:", msg.text())
  })
  await page.emulateMedia({ colorScheme: shared.rendering.colorScheme })
  await page.goto(`${baseUrl}/?review=${encodeURIComponent(reviewId)}`)
  await page.waitForSelector(`[data-testid="fixture-screen"][data-review-id="${reviewId}"]`)
}

test("renders session badge s-w27 and disables boundary waiting buttons", async ({ page }) => {
  await openReview(page, "r-price")
  const headerBadges = page.locator("section header [data-slot='badge']")
  await expect(headerBadges.nth(2)).toHaveText("s-w27")

  const prevButton = page.getByRole("button", { name: "Előző váró" })
  const nextButton = page.getByRole("button", { name: "Következő váró" })

  while (await prevButton.isEnabled()) {
    await prevButton.click()
  }
  await expect(prevButton).toBeDisabled()
  await expect(nextButton).toBeEnabled()

  while (await nextButton.isEnabled()) {
    await nextButton.click()
  }
  await expect(nextButton).toBeDisabled()
  await expect(prevButton).toBeEnabled()
})

test("toggles full window view with button and Esc while preserving mark draft", async ({ page }) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openReview(page, "r-price")

  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await page.locator("#mark-note-input").fill("Félkész jelölés")

  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  const viewer = page.getByTestId("fixture-viewer")
  await expect(viewer).toHaveAttribute("data-maximized", "true")
  const exitButton = page.getByRole("button", { name: /Kilépés a teljes képernyőből/ })
  await expect(exitButton).toBeVisible()

  const covered = await page.evaluate(() => {
    const sidebar = document.querySelector('[data-slot="sidebar"]')
    const appHeader = document.querySelector('[data-testid="fixture-screen"] > header')
    const sidePanel = document.querySelector('[data-testid="fixture-side-panel"]')
    const maximizedContainer = document.querySelector('[data-testid="fixture-viewer"]')?.closest(".fixed")
    if (!sidebar || !appHeader || !sidePanel || !maximizedContainer) return false
    const hitCovers = (el: Element) => {
      const rect = el.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + 8, rect.top + 8)
      return hit !== null && maximizedContainer.contains(hit)
    }
    return hitCovers(sidebar) && hitCovers(appHeader) && hitCovers(sidePanel)
  })
  expect(covered).toBe(true)

  await page.screenshot({ path: join(evidenceFolder, "full-window.png") })

  await exitButton.click()
  await expect(viewer).toHaveAttribute("data-maximized", "false")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")
  await expect(page.locator("#mark-note-input")).toHaveValue("Félkész jelölés")

  await page.getByRole("button", { name: "Mégse" }).click()
  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await expect(viewer).toHaveAttribute("data-maximized", "true")
  await page.keyboard.press("Escape")
  await expect(viewer).toHaveAttribute("data-maximized", "false")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")
})

test("wraps narrow header at 390px and 320px and places decision panel below viewer", async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: scenario.narrowHeight })
    await openReview(page, "r-price")

    const back = page.getByRole("button", { name: backLabel, exact: true })
    const title = page.locator("section header h1")
    const nav = page.getByRole("navigation", { name: "Várakozók közötti navigáció" })
    const prev = page.getByRole("button", { name: "Előző váró" })
    const next = page.getByRole("button", { name: "Következő váró" })
    const viewer = page.getByTestId("fixture-viewer")
    const panel = page.getByTestId("fixture-side-panel")

    for (const loc of [back, title, prev, next]) {
      await expect(loc).toBeVisible()
    }

    const backBox = await back.boundingBox()
    const titleBox = await title.boundingBox()
    const navBox = await nav.boundingBox()
    const viewerBox = await viewer.boundingBox()
    const panelBox = await panel.boundingBox()
    expect(backBox && titleBox && navBox && viewerBox && panelBox).toBeTruthy()
    if (!backBox || !titleBox || !navBox || !viewerBox || !panelBox) continue

    expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(width)
    expect(navBox.x + navBox.width).toBeLessThanOrEqual(width)
    expect(navBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height - 1)
    const overlapsBack =
      titleBox.x < backBox.x + backBox.width &&
      titleBox.x + titleBox.width > backBox.x &&
      titleBox.y < backBox.y + backBox.height &&
      titleBox.y + titleBox.height > backBox.y
    expect(overlapsBack).toBe(false)
    expect(panelBox.y).toBeGreaterThanOrEqual(viewerBox.y + viewerBox.height - 1)

    if (width === 320) {
      await page.screenshot({ path: join(evidenceFolder, "narrow-header.png") })
    }
  }
})

test("guards half-written mark on Vissza, [, ] with Maradok, Esc, Eldobom and restores focus", async ({ page }) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openReview(page, "r-price")
  const prevButton = page.getByRole("button", { name: "Előző váró" })
  const nextButton = page.getByRole("button", { name: "Következő váró" })
  while (await prevButton.isEnabled()) {
    await prevButton.click()
  }
  await nextButton.click()
  const middleId = await page.getByTestId("fixture-screen").getAttribute("data-review-id")
  expect(middleId).toBeTruthy()
  if (!middleId) return

  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await page.locator("#mark-note-input").fill("Félkész megjegyzés")

  const backButton = page.getByRole("button", { name: backLabel, exact: true })
  await backButton.click()

  const dialog = page.getByRole("alertdialog")
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText("Eldobod a félkész megjegyzést?")).toBeVisible()
  await expect(dialog.getByText("A beírt megjegyzés és a jelölés nem mentődik.")).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Maradok" })).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Eldobom" })).toBeVisible()

  await page.screenshot({ path: join(evidenceFolder, "discard-dialog.png") })

  await dialog.getByRole("button", { name: "Maradok" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator("#mark-note-input")).toHaveValue("Félkész megjegyzés")
  await expect(page.getByTestId("frame-coords")).toHaveAttribute("data-x", "10")
  await expect(backButton).toBeFocused()

  await page.keyboard.press("[")
  await expect(dialog).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await expect(page.locator("#mark-note-input")).toHaveValue("Félkész megjegyzés")
  await expect(backButton).toBeFocused()

  await page.keyboard.press("]")
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Eldobom" }).click()
  await expect(page.getByTestId("fixture-screen")).not.toHaveAttribute("data-review-id", middleId)
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "review")

  await openReview(page, middleId)
  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await page.locator("#mark-note-input").fill("Félkész megjegyzés")
  await page.getByRole("button", { name: backLabel, exact: true }).focus()
  await page.keyboard.press("[")
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Eldobom" }).click()
  await expect(page.getByTestId("fixture-screen")).not.toHaveAttribute("data-review-id", middleId)
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "review")

  await openReview(page, middleId)
  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await page.locator("#mark-note-input").fill("Félkész megjegyzés")
  await page.getByRole("button", { name: backLabel, exact: true }).click()
  await dialog.getByRole("button", { name: "Eldobom" }).click()
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
})

test("locks panel controls for mark form, capture, and edit drafts, but allows screen switch in marking mode", async ({ page }) => {
  await openReview(page, "r-price")
  const lockedButtons = [
    page.getByRole("button", { name: "Nézetváltás" }),
    page.getByRole("button", { name: "Szélességváltás" }),
    page.getByRole("button", { name: "Képcsere" }),
    page.getByRole("button", { name: "Döntés rögzítése" }),
  ]

  for (const triggerName of ["Jelölőűrlap nyitása", "HTML képkérés", "Saját jelölés szerkesztése"]) {
    await page.getByRole("button", { name: triggerName }).click()
    for (const button of lockedButtons) {
      await expect(button).toBeDisabled()
    }
    await page.getByRole("button", { name: "Mégse" }).click()
    for (const button of lockedButtons) {
      await expect(button).toBeEnabled()
    }
  }

  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await page.getByRole("button", { name: backLabel, exact: true }).click()
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
})

test("keeps tabs and submit buttons enabled with decision note or comment and guards screen switch", async ({ page }) => {
  await openReview(page, "r-price")
  await page.locator("#decision-note-input").fill("Döntési megjegyzés")

  const submitDecision = page.getByRole("button", { name: "Döntés rögzítése" })
  await expect(submitDecision).toBeEnabled()
  await submitDecision.click()
  await expect(page.getByTestId("decision-submitted-count")).toHaveText("1")

  await page.getByRole("tab", { name: "Napló" }).click()
  await expect(page.getByText("Döntésnapló tartalom")).toBeVisible()

  await page.getByRole("button", { name: backLabel, exact: true }).click()
  await expect(page.getByRole("alertdialog")).toBeVisible()
  await page.getByRole("button", { name: "Maradok" }).click()
  await page.getByRole("tab", { name: "Döntés" }).click()
  await expect(page.locator("#decision-note-input")).toHaveValue("Döntési megjegyzés")

  await page.locator("#decision-note-input").fill("")
  await page.getByRole("tab", { name: "Megjegyzések" }).click()
  await page.locator("#comment-input").fill("Félkész hozzászólás")
  const sendComment = page.getByRole("button", { name: "Hozzászólás küldése" })
  await expect(sendComment).toBeEnabled()
  await sendComment.click()
  await expect(page.getByTestId("comment-submitted-count")).toHaveText("1")

  await page.getByRole("button", { name: backLabel, exact: true }).click()
  await expect(page.getByRole("alertdialog")).toBeVisible()
  await page.getByRole("button", { name: "Maradok" }).click()
  await expect(page.locator("#comment-input")).toHaveValue("Félkész hozzászólás")
})

test("follows Escape precedence in full window and preserves text in note, comment, and search fields", async ({ page }) => {
  await openReview(page, "r-price")
  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await expect(page.getByTestId("mark-draft-form")).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(page.getByTestId("mark-draft-form")).toHaveCount(0)
  await expect(page.getByTestId("fixture-viewer")).toHaveAttribute("data-maximized", "true")

  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-viewer")).toHaveAttribute("data-maximized", "false")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")

  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")

  await openReview(page, "r-price")
  const decisionNote = page.locator("#decision-note-input")
  await decisionNote.focus()
  await decisionNote.fill("Megmaradó döntés")
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")
  await expect(decisionNote).toHaveValue("Megmaradó döntés")

  await page.getByRole("tab", { name: "Megjegyzések" }).click()
  const commentInput = page.locator("#comment-input")
  await commentInput.focus()
  await commentInput.fill("Megmaradó komment")
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")
  await expect(commentInput).toHaveValue("Megmaradó komment")

  const searchInput = page.locator("#shared-search-input")
  await searchInput.focus()
  await searchInput.fill("kereső szöveg")
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")
  await expect(searchInput).toHaveValue("kereső szöveg")
  await expect(searchInput).toBeFocused()
})

test("opens current destination with zero dialogs and unchanged draft text and frame coords", async ({ page }) => {
  await openReview(page, "r-price")
  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await page.locator("#mark-note-input").fill("Aktív keret piszkozat")

  await page.getByRole("button", { name: "Jelenlegi cél" }).click()
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")
  await expect(page.locator("#mark-note-input")).toHaveValue("Aktív keret piszkozat")

  const coords = page.getByTestId("frame-coords")
  await expect(coords).toHaveAttribute("data-x", "10")
  await expect(coords).toHaveAttribute("data-y", "30")
  await expect(coords).toHaveAttribute("data-width", "40")
  await expect(coords).toHaveAttribute("data-height", "70")
})

test("handles arrows, Enter, Space and Escape precedence on focused side-panel tab", async ({ page }) => {
  await openReview(page, "r-price")
  const decisionTab = page.getByRole("tab", { name: "Döntés" })
  const logTab = page.getByRole("tab", { name: "Napló" })
  const commentsTab = page.getByRole("tab", { name: "Megjegyzések" })

  await decisionTab.focus()
  await page.keyboard.press("ArrowRight")
  await expect(logTab).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(logTab).toHaveAttribute("aria-selected", "true")

  await page.keyboard.press("ArrowRight")
  await expect(commentsTab).toBeFocused()
  await page.keyboard.press("Space")
  await expect(commentsTab).toHaveAttribute("aria-selected", "true")

  await page.getByRole("button", { name: "Teljes képernyő" }).click()
  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await page.getByRole("button", { name: /Kilépés a teljes képernyőből/ }).waitFor()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("mark-draft-form")).toHaveCount(0)
  await expect(page.getByTestId("fixture-viewer")).toHaveAttribute("data-maximized", "true")

  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-viewer")).toHaveAttribute("data-maximized", "false")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")

  await decisionTab.focus()
  await expect(decisionTab).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
})

test("handles arrows, Space and Escape precedence on focused decision radio button", async ({ page }) => {
  await openReview(page, "r-price")
  const acceptedRadio = page.getByRole("radio", { name: "Elfogadva", exact: true })
  const changesRadio = page.getByRole("radio", { name: "Elfogadva változtatással" })
  const maximize = page.getByRole("button", { name: "Teljes képernyő" })

  await acceptedRadio.focus()
  await expect(acceptedRadio).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(changesRadio).toBeFocused()
  await page.keyboard.press("Space")
  await expect(changesRadio).toBeChecked()

  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await changesRadio.focus()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("mark-draft-form")).toHaveCount(0)
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-review-id", "r-price")

  await maximize.click()
  await expect(page.getByTestId("fixture-viewer")).toHaveAttribute("data-maximized", "true")
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-viewer")).toHaveAttribute("data-maximized", "false")

  await changesRadio.focus()
  await changesRadio.hover()
  await maximize.hover()
  await expect(
    page.locator('[data-slot="tooltip-content"][data-open]').filter({
      hasText: "Teljes képernyő:",
    })
  ).toBeVisible()
  await expect(changesRadio).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
})
