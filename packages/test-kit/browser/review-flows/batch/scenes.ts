import { reviewsRoutes } from "@easter-review-desk/contract/http/reviews/group"
import { expect, type Page } from "@playwright/test"
import { batch } from "../../../fixtures/review-flows/batch/batch.ts"
import { scrollCardAndAncestorsToTop } from "../../batch-results/editor.ts"
import { drawRegion, type Drawn, type Prescribed } from "./region.ts"

export const scenes = ["sorozat.png", "sorozat-atnezett.png", "sorozat-teljes.png", "sorozat-rendben-kerdes.png", "jeloles-sorozat.png"] as const
export type Scene = (typeof scenes)[number]

export function parts(page: Page) {
  const detail = page.locator("[data-batch-detail]")
  return {
    detail,
    heading: detail.locator("h2").first(),
    picture: detail.getByRole("img").first(),
    mark: detail.getByRole("textbox", { name: "Mit látsz itt?" }),
    whole: detail.getByRole("textbox", { name: "Megjegyzés az egész képhez" }),
    saveWhole: detail.getByRole("button", { name: "Megjegyzés mentése" }),
    save: detail.getByRole("button", { name: "Mentés", exact: true }),
    colors: detail.getByRole("group", { name: "A jelölés színe" }),
    dialog: page.getByRole("alertdialog"),
    fullScreen: page.getByRole("button", { name: "Teljes képernyő", exact: true }),
    exit: page.getByRole("button", { name: /Kilépés a teljes képernyőből/ }),
  }
}

export async function openBatch(page: Page, heading: string = batch.firstHeading) {
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  const ui = parts(page)
  await expect(ui.heading).toHaveText(heading)
  await expect(ui.detail.getByRole("button", { name: "Rendben A" })).toBeEnabled()
}

export async function saveMark(page: Page, note: string, region: Prescribed) {
  const ui = parts(page)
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

export async function saveWhole(page: Page, note: string) {
  const ui = parts(page)
  await ui.whole.fill(note)
  await ui.saveWhole.click()
  await expect(ui.saveWhole).toBeDisabled()
  await expect(ui.detail.getByRole("button", { name: "Rendben A" })).toBeEnabled()
}

async function sorozat(page: Page): Promise<Drawn> {
  const ui = parts(page)
  await openBatch(page)
  await page.keyboard.press("a")
  await expect(ui.heading).toHaveText(batch.secondHeading)
  await expect(ui.detail.getByRole("button", { name: "Változtatni X" })).toBeEnabled()
  await page.keyboard.press("x")
  return saveMark(page, batch.markNote, batch.wide)
}

async function rendbenKerdes(page: Page): Promise<Drawn> {
  const ui = parts(page)
  await openBatch(page)
  await page.keyboard.press("x")
  const drawn = await saveMark(page, batch.markNote, batch.wide)
  await saveWhole(page, batch.wholeNote)
  await ui.detail.focus()
  await page.keyboard.press("a")
  await expect(ui.dialog).toBeVisible()
  return drawn
}

export async function play(page: Page, scene: Scene): Promise<Drawn> {
  const drawn = await drawScene(page, scene)
  // Scrolling can leave the pointer over a mark or the return button.
  await page.mouse.move(0, 0)
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveCount(0)
  return drawn
}

async function drawScene(page: Page, scene: Scene): Promise<Drawn> {
  const ui = parts(page)
  if (scene === "sorozat.png") return sorozat(page)
  if (scene === "sorozat-atnezett.png") {
    await openBatch(page)
    await page.keyboard.press("x")
    await ui.colors.getByRole("button", { name: "Zöld" }).click()
    await ui.detail.getByRole("button", { name: "Kör" }).click()
    const drawn = await saveMark(page, batch.circleNote, batch.circle)
    await saveWhole(page, batch.wholeNote)
    await ui.saveWhole.evaluate((button) => { button.scrollIntoView({ block: "end" }) })
    return drawn
  }
  if (scene === "sorozat-rendben-kerdes.png") return rendbenKerdes(page)
  if (scene === "sorozat-teljes.png") {
    const drawn = await rendbenKerdes(page)
    await ui.dialog.getByRole("button", { name: "Mégse", exact: true }).click()
    await expect(ui.dialog).toBeHidden()
    await ui.fullScreen.click()
    await expect(ui.exit).toBeVisible()
    await scrollCardAndAncestorsToTop(ui.picture)
    return drawn
  }
  const drawn = await sorozat(page)
  await page.getByRole("button", { name: "Vissza", exact: true }).click()
  await openBatch(page, "Rendelések · 390 px")
  await page.getByRole("button", { name: /vissza a szerkesztőbe/ }).first().click()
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
