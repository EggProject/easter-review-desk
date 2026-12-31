import { config as shared } from "@easter-review-desk/browser-harness/config"
import { rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Locator, type Page } from "@playwright/test"
import { uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { batchItem, nineKindFixtures, pairItem, textItem, type FixtureItem } from "../app-routes/fixtures.ts"
import { deskTest } from "../app-routes/harness.ts"
import { expectCleanViewer, openDeskPage, waitForImages } from "../app-routes/reads.ts"
import { drag, editor, sampleRect } from "../batch-marking/editor.ts"
import { bounds, drawRectangle, saveNote, selectPassage } from "./gestures.ts"

const test = deskTest()
const drawLabel = "Jelölés rajzolása"
const draftNote = "Mit látsz itt?"
const markRegion = { name: "Jelölések", exact: true }
const framedOverlay = '[aria-hidden="true"][style][class*="outline-mark-"]:not([data-mark-draft])'

async function openReview(page: Page, deskUrl: string, item: FixtureItem) {
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files)
  const url = `${deskUrl}/?review=${encodeURIComponent(reviewId)}`
  await openDeskPage(page, url)
  await expectCleanViewer(page, item.meta.title)
  return async () => {
    await page.reload()
    await expect(page).toHaveURL(url)
    await expectCleanViewer(page, item.meta.title)
  }
}

async function fixture(kind: "variants" | "video") {
  const entry = (await nineKindFixtures()).find((fixture) => fixture.kind === kind)
  if (entry === undefined) throw new Error(`Missing ${kind} fixture`)
  return entry.item
}

async function expectOwnNote(row: Locator, note: string, author: string) {
  await expect(row).toHaveCount(1)
  await expect(row.getByText(author, { exact: true })).toBeVisible()
  const comment = row.getByText(note, { exact: true })
  await expect(comment).toBeVisible()
  expect(await comment.textContent()).toBe(note)
}

async function expectRectangle(target: Locator, frame: Locator, rect: { x: number; y: number; w: number; h: number }) {
  await expect(frame).toBeVisible()
  const picture = await bounds(target)
  const box = await bounds(frame)
  expect((box.x - picture.x) / picture.width).toBeCloseTo(rect.x, shared.scenarios.coordinateDigits)
  expect((box.y - picture.y) / picture.height).toBeCloseTo(rect.y, shared.scenarios.coordinateDigits)
  expect(box.width / picture.width).toBeCloseTo(rect.w, shared.scenarios.coordinateDigits)
  expect(box.height / picture.height).toBeCloseTo(rect.h, shared.scenarios.coordinateDigits)
}

test("picture pair restores the box on the after image and the exact own note", async ({ deskUrl, page }) => {
  const item = await pairItem({ title: "Terméklap képpár", question: "Megfelel az elrendezés?" })
  const reload = await openReview(page, deskUrl, item)
  const selector = '[data-testid="image-shot"][data-side="b"]'
  const picture = page.locator(selector)
  const rect = { x: 0.2, y: 0.4, w: 0.35, h: 0.12 }
  const note = "A gomb melletti mező túl szűk."
  await waitForImages(page, selector, 1)
  await page.getByRole("button", { name: drawLabel, exact: true }).click()
  await drawRectangle(page, picture, rect)
  await saveNote(page, page.getByRole("textbox", { name: draftNote }), note)

  await reload()
  await waitForImages(page, selector, 1)
  await expectOwnNote(page.getByRole("region", markRegion).getByRole("listitem"), note, "Te · Utána")
  await expectRectangle(picture, page.getByRole("button", { name: "1. jelölés, Utána", exact: true }), rect)
})

test("image variant restores the box on the chosen card and the exact own note", async ({ deskUrl, page }) => {
  const reload = await openReview(page, deskUrl, await fixture("variants"))
  const label = "Cím melletti nyilak"
  const note = "A kártyák széle levágva."
  const rect = { x: 0.1, y: 0.3, w: 0.3, h: 0.4 }
  const enlarge = page.getByRole("button", { name: `${label} nagyítása`, exact: true })
  const dialog = page.getByRole("dialog")
  const picture = `[data-slot="dialog-content"] [data-variant-picture] img`
  await enlarge.click()
  await dialog.getByRole("button", { name: drawLabel, exact: true }).click()
  await waitForImages(page, picture, 1)
  await drawRectangle(page, page.locator(picture), rect)
  await saveNote(page, dialog.getByRole("textbox", { name: draftNote }), note)

  await reload()
  const cardImageSelector = `img[alt="${label}"]`
  await waitForImages(page, cardImageSelector, 1)
  const cardImage = page.locator(cardImageSelector)
  const card = page.locator('[data-slot="card"]').filter({ has: cardImage })
  await expectRectangle(cardImage, card.locator(framedOverlay), rect)
  await enlarge.click()
  await expectOwnNote(dialog.getByRole("region", markRegion).getByRole("listitem"), note, "Te")
})

test("text restores the highlighted quote on the after side and the exact own note", async ({ deskUrl, page }) => {
  const item = textItem({ title: "Szállítási tájékoztató", question: "Egyértelmű a tájékoztató?" })
  const reload = await openReview(page, deskUrl, item)
  const passage = page.locator('[data-text-side="after"]')
  const quote = "tájékoztató"
  const start = "Az új ".length
  const end = start + quote.length
  const note = "A tájékoztató legyen pontosabb."
  await selectPassage(page, passage, start, end)
  const mark = page.getByRole("button", { name: /^Megjelölés/u })
  await expect(mark).toHaveAttribute("data-passage-quote", quote)
  await mark.click()
  await page.getByRole("textbox", { name: draftNote }).fill(note)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  const row = page.getByTestId("text-mark-row")
  await expectOwnNote(row, note, "Te · Utána")

  await reload()
  await expectOwnNote(row, note, "Te · Utána")
  await expect(row).toHaveAttribute("data-passage-start", String(start))
  await expect(row).toHaveAttribute("data-passage-end", String(end))
  await expect(row.getByText(`„${quote}”`, { exact: true })).toBeVisible()
  await expect(passage.locator("mark")).toHaveText(quote)
  await expect(passage.locator("mark")).toBeVisible()
  await expect(page.locator('[data-text-side="before"] mark')).toHaveCount(0)
})

test("video restores the mark at three seconds and the exact own note", async ({ deskUrl, page }) => {
  const reload = await openReview(page, deskUrl, await fixture("video"))
  const stage = page.locator("[data-video-stage]")
  const video = stage.locator("video")
  const note = "A betöltési jelzés itt eltűnik."
  const time = 3
  const label = "0:03,0"
  const rect = { x: 0.2, y: 0.3, w: 0.35, h: 0.4 }
  expect(await rendered(video, () => video.evaluate((element: HTMLVideoElement) => element.readyState), value => value >= 2)).toBeGreaterThanOrEqual(2)
  await video.evaluate((element: HTMLVideoElement, seconds) => { element.currentTime = seconds }, time)
  await expect(page.getByTestId("video-current-time")).toHaveText(`Aktuális idő: ${label}`)
  await page.getByRole("button", { name: "Jelölés ide", exact: true }).click()
  const field = page.getByRole("textbox", { name: "Mit látsz ennél a pillanatnál?" })
  await expect(field).toBeFocused()
  await drawRectangle(page, stage, rect)
  await saveNote(page, field, note)

  await reload()
  const row = page.getByTestId("video-mark-row")
  const frame = stage.locator(framedOverlay)
  await expectOwnNote(row, note, "Te")
  await expect(row.getByText(label, { exact: true })).toBeVisible()
  await expect(frame).toHaveCount(0)
  await page.getByRole("group", { name: "Idővonal" })
    .getByRole("button", { name: `1. jelölés, ${label}`, exact: true }).click()
  expect(await rendered(video, () => video.evaluate((element: HTMLVideoElement) => element.currentTime), value => typeof value === "number" && Math.abs(value - time) < 0.5 * 10 ** -shared.scenarios.seekDigits)).toBeCloseTo(time, shared.scenarios.seekDigits)
  await expectRectangle(stage, frame, rect)
})

test("batch restores the box on the chosen frame and the exact own note", async ({ deskUrl, page }) => {
  const item = await batchItem({ title: "Admin képsorozat", question: "Rendben vannak az admin oldalak?" })
  const reload = await openReview(page, deskUrl, item)
  const ui = editor(page)
  const label = "Termékek, 390 px"
  const select = page.getByRole("button", { name: `${label} kiválasztása`, exact: true })
  const note = "A lista szűrője túl közel van a címhez."
  await select.click()
  await expect(ui.frame).toHaveAttribute("data-frame-id", "frame-02")
  await ui.change.click()
  await drag(page, ui.picture)
  await saveNote(page, ui.mark, note)

  await reload()
  await page.getByRole("button", { name: `${label} vissza a szerkesztőbe`, exact: true }).click()
  await expect(ui.frame).toHaveAttribute("data-frame-id", "frame-02")
  await expectOwnNote(ui.detail.getByRole("region", markRegion).getByRole("listitem"), note, "Te")
  await expectRectangle(ui.picture, ui.detail.getByRole("button", { name: `1. jelölés, ${label}`, exact: true }), sampleRect)
})
