import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { catalogues } from "../../app-routes/decision-language.ts"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { expect, type Page } from "@playwright/test"
import { batch } from "@easter-review-desk/test-fixtures/review-flows/batch/batch"
import { scrollCardAndAncestorsToTop } from "../../batch-results/editor.ts"
import { drawRegion, type Drawn, type Prescribed } from "./region.ts"

export const scenes = ["sorozat.png", "sorozat-atnezett.png", "sorozat-teljes.png", "sorozat-rendben-kerdes.png", "jeloles-sorozat.png"] as const
export type Scene = (typeof scenes)[number]

export function parts(page: Page, language: Language = "hu") {
  const { editors, review } = catalogues[language]
  const detail = page.locator("[data-batch-detail]")
  return {
    detail,
    heading: detail.locator("h2").first(),
    picture: detail.getByRole("img").first(),
    mark: detail.getByRole("textbox", { name: editors.mark.note }),
    whole: detail.getByRole("textbox", { name: editors.batch.comment }),
    saveWhole: detail.getByRole("button", { name: editors.batch.saveComment }),
    save: detail.getByRole("button", { name: editors.save, exact: true }),
    colors: detail.getByRole("group", { name: editors.mark.color }),
    dialog: page.getByRole("alertdialog"),
    fullScreen: page.getByRole("button", { name: review.full, exact: true }),
    exit: page.getByRole("button", { name: review.exit }),
  }
}

export async function openBatch(page: Page, heading: string = batch.firstHeading, language: Language = "hu") {
  await page.getByRole("button", { name: catalogues[language].navigation.open }).click()
  const ui = parts(page, language)
  await expect(ui.heading).toHaveText(heading)
  await expect(ui.detail.getByRole("button", { name: catalogues[language].editors.batch.ok + " A" })).toBeEnabled()
}

export async function saveMark(page: Page, note: string, region: Prescribed, language: Language = "hu") {
  const ui = parts(page, language)
  const drawn = await drawRegion(page, ui.picture, region)
  await ui.mark.fill(note)
  // The Desk restores focus only after it has decoded the saved mark.
  const path = new RegExp("^" + reviewsRoutes.saveMark.replace(":reviewId", "[^/]+") + "$", "u")
  const [saved] = await Promise.all([
    page.waitForResponse(response => response.request().method() === "POST" && path.test(new URL(response.url()).pathname)),
    ui.save.click(),
  ])
  expect(saved.status()).toBe(200)
  await saved.finished()
  await expect(ui.detail).toBeFocused()
  await expect(ui.mark).toHaveCount(0)
  return drawn
}

export async function saveWhole(page: Page, note: string, language: Language = "hu") {
  const ui = parts(page, language)
  await ui.whole.fill(note)
  await ui.saveWhole.click()
  await expect(ui.saveWhole).toBeDisabled()
  await expect(ui.detail.getByRole("button", { name: catalogues[language].editors.batch.ok + " A" })).toBeEnabled()
}

async function sorozat(page: Page, language: Language = "hu"): Promise<Drawn> {
  const ui = parts(page, language)
  await openBatch(page, batch.firstHeading, language)
  await page.keyboard.press("a")
  await expect(ui.heading).toHaveText(batch.secondHeading)
  await expect(ui.detail.getByRole("button", { name: catalogues[language].editors.batch.change + " X" })).toBeEnabled()
  await page.keyboard.press("x")
  return saveMark(page, batch.markNote, batch.wide, language)
}

async function rendbenKerdes(page: Page, language: Language = "hu"): Promise<Drawn> {
  const ui = parts(page, language)
  await openBatch(page, batch.firstHeading, language)
  await page.keyboard.press("x")
  const drawn = await saveMark(page, batch.markNote, batch.wide, language)
  await saveWhole(page, batch.wholeNote, language)
  await ui.detail.focus()
  await page.keyboard.press("a")
  await expect(ui.dialog).toBeVisible()
  return drawn
}

export async function play(page: Page, scene: Scene, language: Language = "hu"): Promise<Drawn> {
  const drawn = await drawScene(page, scene, language)
  // Scrolling can leave the pointer over a mark or the return button.
  await page.mouse.move(0, 0)
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveCount(0)
  return drawn
}

async function drawScene(page: Page, scene: Scene, language: Language = "hu"): Promise<Drawn> {
  const ui = parts(page, language)
  if (scene === "sorozat.png") return sorozat(page, language)
  if (scene === "sorozat-atnezett.png") {
    await openBatch(page, batch.firstHeading, language)
    await page.keyboard.press("x")
    await ui.colors.getByRole("button", { name: catalogues[language].editors.mark.green }).click()
    await ui.detail.getByRole("button", { name: catalogues[language].editors.mark.circle }).click()
    const drawn = await saveMark(page, batch.circleNote, batch.circle, language)
    await saveWhole(page, batch.wholeNote, language)
    await ui.saveWhole.evaluate((button) => { button.scrollIntoView({ block: "end" }) })
    return drawn
  }
  if (scene === "sorozat-rendben-kerdes.png") return rendbenKerdes(page, language)
  if (scene === "sorozat-teljes.png") {
    const drawn = await rendbenKerdes(page, language)
    await ui.dialog.getByRole("button", { name: catalogues[language].editors.cancel, exact: true }).click()
    await expect(ui.dialog).toBeHidden()
    await ui.fullScreen.click()
    await expect(ui.exit).toBeVisible()
    await scrollCardAndAncestorsToTop(ui.picture)
    return drawn
  }
  const drawn = await sorozat(page, language)
  await page.getByRole("button", { name: catalogues[language].review.back, exact: true }).click()
  await openBatch(page, "Rendelések · 390 px", language)
  await page.getByRole("button", { name: language === "hu" ? /vissza a szerkesztőbe/ : /to the editor$/ }).first().click()
  await scrollCardAndAncestorsToTop(ui.detail)
  return drawn
}

export async function observe(page: Page) {
  const ui = parts(page)
  const text = async (locator: ReturnType<Page["locator"]>) => (await locator.count()) === 0 || !(await locator.first().isVisible())
    ? null : (await locator.first().innerText()).replace(/\s+/g, " ").trim()
  const full = await ui.exit.isVisible()
  return {
    heading: await text(ui.heading),
    progress: full ? null : await text(page.locator("[data-slot=progress-label]")),
    marks: await text(ui.detail.locator('xpath=.//h2[normalize-space()="Jelölések"]/..')),
    whole: await ui.detail.getByLabel("Megjegyzés az egész képhez").inputValue(),
    reviewed: full ? null : await text(page.locator('xpath=//h2[starts-with(normalize-space(),"Átnézett képek (")]/..')),
    dialog: await text(ui.dialog),
    fullScreen: full,
  }
}
