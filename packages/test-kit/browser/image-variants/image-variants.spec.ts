import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"

const evidenceFolder = fileURLToPath(
  new URL("../../../../docs/evidence/issue-47/", import.meta.url)
)

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  return typeof Object.entries(value).find(([key]) => key === "url")?.[1] === "string"
}

let service: StartedService | undefined
let baseUrl = ""

test.beforeAll(async () => {
  service = await startService(
    "packages/test-kit/browser/image-variants/serve.ts"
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

async function openGrid(page: Page, width = 1400): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`${baseUrl}/?review=r-carousel`)
  await page.waitForSelector('[data-testid="variants-fixture"]', { timeout: 20000 })
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában: Ezt választom" })
  ).toBeVisible()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function readWritesCount(value: unknown): number {
  if (!isRecord(value)) throw new Error("unexpected writes state")
  const count: unknown = value.count
  if (typeof count !== "number") throw new Error("unexpected writes state")
  return count
}

async function serverWrites(page: Page): Promise<number> {
  const response = await page.request.get(`${baseUrl}/fixture/writes`)
  expect(response.status()).toBe(200)
  return readWritesCount(await response.json())
}

function cards(page: Page): Locator {
  return page.locator("[data-slot='card']")
}

function cardTitles(page: Page): Locator {
  return page.locator("[data-slot='card-title']")
}

function dialog(page: Page): Locator {
  return page.getByRole("dialog")
}

/** The enlarged window while the discard question covers it: the question hides it from the role tree. */
function windowPane(page: Page): Locator {
  return page.locator("[data-slot='dialog-content']")
}

async function openEnlarged(page: Page, option: string): Promise<void> {
  await page.getByRole("button", { name: `${option} nagyítása` }).click()
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByRole("heading", { name: option })).toBeVisible()
}

function drawToggle(page: Page): Locator {
  return page.getByRole("button", { name: "Jelölés rajzolása" })
}

function noteField(page: Page): Locator {
  return page.getByRole("textbox", { name: "Mit látsz itt?" })
}

function markList(page: Page): Locator {
  return dialog(page).getByRole("region", { name: "Jelölések" })
}

function discardQuestion(page: Page): Locator {
  return page.getByRole("alertdialog", { name: "Eldobod a félkész megjegyzést?" })
}

async function drawFrame(page: Page): Promise<void> {
  const box = await dialog(page).getByAltText("Nyilak a cím sorában").boundingBox()
  if (box === null) throw new Error("missing the B variant picture")
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.3)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.7, {
    steps: 5,
  })
  await page.mouse.up()
}

async function drawHalfMark(page: Page): Promise<void> {
  await drawToggle(page).click()
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "true")
  await drawFrame(page)
  await expect(noteField(page)).toBeVisible()
  await noteField(page).fill("A kártyák széle levágva.")
}

test("stands the Mostani állapot and exactly three cards with exactly one Javasolt badge, and choosing B selects b", async ({
  page,
}) => {
  await openGrid(page)
  await expect(cards(page)).toHaveCount(4)
  await expect(cardTitles(page)).toHaveText([
    "Mostani állapot",
    "Nyilak a kártyasor két szélén",
    "Nyilak a cím sorában",
    "Pontok a sor alatt",
  ])
  await expect(cards(page).filter({ hasText: "Javasolt" })).toHaveCount(1)
  await expect(cards(page).filter({ hasText: "Javasolt" })).toHaveText(
    /Nyilak a cím sorában/
  )
  await expect(cards(page).locator("img")).toHaveCount(4)
  // The agent mark of the B option is already on its card: one numbered frame.
  await expect(
    cards(page)
      .filter({ hasText: "Nyilak a cím sorában" })
      .locator("[data-slot='badge']")
      .filter({ hasText: /^1$/ })
  ).toHaveCount(1)

  const bChoose = page.getByRole("button", {
    name: "Nyilak a cím sorában: Ezt választom",
  })
  await bChoose.click()
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában: Kiválasztva" })
  ).toBeVisible()
  // The shared draft holds b: the decision panel's radio for B is the checked one.
  const bRadio = page.getByRole("radio", { name: /Nyilak a cím sorában/ })
  await expect(bRadio).toBeChecked()
  await expect(
    page.getByRole("radio", { name: /Nyilak a kártyasor két szélén/ })
  ).not.toBeChecked()

  await page.screenshot({ path: join(evidenceFolder, "variant-grid.png") })
})

test("enlarges B over the current state, the handle reveals both, and Jelölés rajzolása swaps the slider for the markable picture", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await expect(
    dialog(page).getByText("Válassz változatot az összehasonlításhoz.")
  ).toBeVisible()

  const slider = page.getByRole("slider", { name: "Képek összehasonlítása" })
  await expect(slider).toBeVisible()
  await expect(slider).toHaveAttribute("aria-valuenow", "50")
  const before = dialog(page).locator("[data-slot='compare-slider-before'] img")
  const after = dialog(page).locator("[data-slot='compare-slider-after'] img")
  await expect(before).toHaveAttribute("src", /picture-18\.svg$/)
  await expect(after).toHaveAttribute("src", /picture-20\.svg$/)
  await expect(dialog(page).getByText("Mostani állapot")).toBeVisible()
  // The drag needs the settled panes: the value is read from the position the pointer ends at.
  await page.waitForFunction(() => {
    const root = document.querySelector<HTMLElement>("[data-slot='compare-slider']")
    const images = root?.querySelectorAll("img")
    if (!images || images.length < 2) return false
    return Array.from(images).every((image) => image.complete)
  })

  const box = await slider.boundingBox()
  if (box === null) throw new Error("missing the compare slider")
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.5, {
    steps: 10,
  })
  await page.mouse.up()
  const clip = await page.evaluate(() => {
    const root = document.querySelector<HTMLElement>("[data-slot='compare-slider']")
    const beforePane = root?.querySelector<HTMLElement>(
      "[data-slot='compare-slider-before']"
    )
    const afterPane = root?.querySelector<HTMLElement>(
      "[data-slot='compare-slider-after']"
    )
    if (!root || !beforePane || !afterPane) return null
    return {
      value: root.ariaValueNow,
      before: beforePane.style.clipPath,
      after: afterPane.style.clipPath,
    }
  })
  expect(clip).not.toBeNull()
  if (!clip || clip.value === null) throw new Error("missing the slider value")
  const value = Number(clip.value)
  expect(value).toBeGreaterThan(0)
  expect(value).toBeLessThan(50)
  // The browser rounds the written insets, so each pane's revealed share is checked within half a percent.
  const beforeShare = Number(/([\d.]+)%/.exec(clip.before)?.[1])
  const afterShare = Number(/([\d.]+)%/.exec(clip.after)?.[1])
  expect(beforeShare).toBeGreaterThan(0)
  expect(beforeShare).toBeLessThan(100)
  expect(Math.abs(beforeShare - value)).toBeLessThan(0.5)
  expect(Math.abs(afterShare - (100 - value))).toBeLessThan(0.5)

  await page.screenshot({ path: join(evidenceFolder, "variant-compare.png") })

  await drawToggle(page).click()
  await expect(slider).toHaveCount(0)
  await expect(
    dialog(page).getByAltText("Nyilak a cím sorában")
  ).toBeVisible()
  await expect(
    dialog(page).getByRole("button", { name: "1. jelölés, Nyilak a cím sorában" })
  ).toBeVisible()
})

test("keeps the window open on an outside press without a frame, and locks the switch, Bezárás, Ezt választom and the outside press on a half-done mark", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawToggle(page).click()
  await page.mouse.click(8, 8)
  await expect(dialog(page)).toBeVisible()
  await expect(discardQuestion(page)).toHaveCount(0)

  await drawFrame(page)
  await noteField(page).fill("A kártyák széle levágva.")
  await page.screenshot({ path: join(evidenceFolder, "variant-mark-draft.png") })

  const switchGroup = page.getByRole("group", { name: "Változatok" })
  const otherOption = switchGroup.getByRole("button", {
    name: "Nyilak a kártyasor két szélén",
  })
  await expect(otherOption).toBeDisabled()
  await otherOption.click({ force: true })
  await expect(
    dialog(page).getByRole("heading", { name: "Nyilak a cím sorában" })
  ).toBeVisible()

  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(discardQuestion(page)).toBeVisible()
  await expect(windowPane(page)).toBeVisible()
  await discardQuestion(page).getByRole("button", { name: "Maradok" }).click()
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(dialog(page)).toBeVisible()
  // Maradok kept the drawn frame and the typed note.
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()
  await expect(noteField(page)).toHaveValue("A kártyák széle levágva.")

  await dialog(page).getByRole("button", { name: "Ezt választom" }).click()
  await expect(discardQuestion(page)).toBeVisible()
  await expect(windowPane(page)).toBeVisible()
  await discardQuestion(page).getByRole("button", { name: "Maradok" }).click()
  await expect(discardQuestion(page)).toHaveCount(0)

  await page.mouse.click(8, 8)
  await expect(discardQuestion(page)).toBeVisible()
  await expect(windowPane(page)).toBeVisible()
})

test("discards the half-done mark on Eldobom, saves nothing and returns the focus to the original Nagyítás button", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawHalfMark(page)
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()

  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(discardQuestion(page)).toBeVisible()
  await discardQuestion(page).getByRole("button", { name: "Eldobom" }).click()
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában nagyítása" })
  ).toBeFocused()

  // The half-done mark was not saved: the B list still holds the agent mark alone.
  await openEnlarged(page, "Nyilak a cím sorában")
  await expect(markList(page).getByRole("listitem")).toHaveCount(1)
  await expect(
    markList(page).getByRole("listitem").filter({
      hasText: "A kártyák széle levágva.",
    })
  ).toHaveCount(0)
  await expect(dialog(page).locator("[data-mark-draft]")).toHaveCount(0)
})

test("turns marking off on the first Escape and closes the window on the second", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawToggle(page).click()
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "true")

  await page.keyboard.press("Escape")
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  await expect(dialog(page)).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában nagyítása" })
  ).toBeFocused()
})

test("saves the B mark to the B picture alone and leaves the other variants untouched", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawHalfMark(page)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(noteField(page)).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  const saved = markList(page).getByRole("listitem").filter({
    hasText: "A kártyák széle levágva.",
  })
  await expect(saved).toHaveCount(1)

  // Marking again shows the saved frame on the B picture beside the agent frame.
  await drawToggle(page).click()
  await expect(
    dialog(page).getByRole("button", { name: "1. jelölés, Nyilak a cím sorában" })
  ).toBeVisible()
  await expect(
    dialog(page).getByRole("button", { name: "2. jelölés, Nyilak a cím sorában" })
  ).toBeVisible()
  await drawToggle(page).click()

  // Another variant shows its own picture with no mark of B.
  await page
    .getByRole("group", { name: "Változatok" })
    .getByRole("button", { name: "Nyilak a kártyasor két szélén" })
    .click()
  await expect(
    dialog(page).getByRole("heading", { name: "Nyilak a kártyasor két szélén" })
  ).toBeVisible()
  await expect(
    dialog(page).locator("[data-slot='compare-slider-before'] img")
  ).toHaveAttribute("src", /picture-17\.svg$/)
  await expect(
    markList(page).getByText("Ehhez a változathoz nincs jelölés")
  ).toBeVisible()
  await expect(
    markList(page).getByRole("listitem").filter({
      hasText: "A kártyák széle levágva.",
    })
  ).toHaveCount(0)

  // The agent mark stayed on B, and the saved mark shows on the B card alone.
  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  const bCard = cards(page).filter({ hasText: "Nyilak a cím sorában" })
  const aCard = cards(page).filter({ hasText: "Nyilak a kártyasor két szélén" })
  const cCard = cards(page).filter({ hasText: "Pontok a sor alatt" })
  // The frames on the card are numbered: the saved mark shows on the B card alone.
  await expect(
    bCard.locator("[data-slot='badge']").filter({ hasText: /^2$/ })
  ).toHaveCount(1)
  await expect(bCard.locator("[data-slot='badge']").filter({ hasText: /^1$/ })).toHaveCount(1)
  await expect(aCard.locator("[data-slot='badge']")).toHaveCount(0)
  await expect(cCard.locator("[data-slot='badge']")).toHaveCount(0)
  await expect(aCard.locator("img")).toHaveAttribute("src", /picture-17\.svg$/)
  await expect(cCard.locator("img")).toHaveAttribute("src", /picture-19\.svg$/)
})

test("closes on Ezt választom with the shared draft on b, the badge and radio selected, and zero server writes; the slider keeps the saved note in the list with no frame over the pictures", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")

  await expect(
    markList(page)
      .getByRole("listitem")
      .filter({ hasText: "Nézd meg a két lapozónyilat a cím sorában." })
  ).toBeVisible()
  await expect(dialog(page).locator("[data-mark-draft]")).toHaveCount(0)
  await expect(
    dialog(page).getByRole("button", { name: /^1\. jelölés,\s*$/ })
  ).toHaveCount(0)

  const before = await serverWrites(page)
  await dialog(page).getByRole("button", { name: "Ezt választom" }).click()
  await expect(dialog(page)).toHaveCount(0)
  const after = await serverWrites(page)
  expect(after - before).toBe(0)
  expect(after).toBe(0)

  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában: Kiválasztva" })
  ).toBeVisible()
  await expect(page.getByRole("radio", { name: /Nyilak a cím sorában/ })).toBeChecked()
})

test("closes the window over a half-done comment without a question and keeps the exact text", async ({
  page,
}) => {
  await openGrid(page)
  await page.getByRole("tab", { name: /Megjegyzések/ }).click()
  const comment = page.getByRole("textbox", {
    name: "Új megjegyzés az egész tételhez",
  })
  const typed = "Ez a hozzászólás félig kész."
  await comment.fill(typed)

  await openEnlarged(page, "Nyilak a cím sorában")
  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(comment).toHaveValue(typed)
})

test("closes the window over a half-done decision note without a question and keeps the exact text", async ({
  page,
}) => {
  await openGrid(page)
  const note = page.getByRole("textbox", {
    name: "Megjegyzés vagy kért változtatás",
  })
  const typed = "Ez a döntési megjegyzés félig kész."
  await note.fill(typed)

  await openEnlarged(page, "Nyilak a cím sorában")
  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(note).toHaveValue(typed)
})

test("saves nothing on Mégse and returns the focus to the Jelölés rajzolása button", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  const before = await serverWrites(page)
  await drawHalfMark(page)
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()

  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(noteField(page)).toHaveCount(0)
  await expect(dialog(page).locator("[data-mark-draft]")).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  await expect(drawToggle(page)).toBeFocused()
  await expect(
    markList(page).getByRole("listitem").filter({
      hasText: "A kártyák széle levágva.",
    })
  ).toHaveCount(0)
  const after = await serverWrites(page)
  expect(after - before).toBe(0)
})
