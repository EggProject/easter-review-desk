import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import { comparisonKeys } from "../../fixtures/i18n-screens/controls.ts"
import { catalogues } from "../app-routes/decision-language.ts"

async function checkForm(page: Page, language: Language) {
  const { decision, signIn, navigation, editors } = catalogues[language]
  const email = page.getByRole("textbox", { name: signIn.email })
  await page.locator('label[for="example-email"]').click()
  await expect(email).toBeFocused()
  await email.fill("desk@example.test")
  const comment = page.getByRole("textbox", { name: decision.comment })
  const note = decision.comment + "\n" + decision.accept
  await comment.fill(note)
  const choices = page.locator('[data-example="choices"]')
  const checkbox = choices.getByRole("checkbox", { name: navigation.all })
  const toggle = choices.getByRole("button", { name: decision.accept })
  const active = choices.getByRole("switch", { name: editors.batch.active })
  for (const element of [checkbox, active, toggle]) {
    const attribute = element === toggle ? "aria-pressed" : "aria-checked"
    await expect(element).toHaveAttribute(attribute, "false")
    await element.click()
    await expect(element).toHaveAttribute(attribute, "true")
    await element.press("Space")
    await expect(element).toHaveAttribute(attribute, "false")
  }
  await expect(email).toHaveValue("desk@example.test")
  await expect(comment).toHaveValue(note)
}

async function checkOverlays(page: Page, language: Language) {
  const { decision, editors, key, navigation, ui, submissions } = catalogues[language]
  const trigger = page.locator('[data-example="dropdown-menu"]').getByRole("button")
  await trigger.press("Enter")
  const menu = page.getByRole("menu")
  const first = menu.getByRole("menuitem", { name: decision.accept, exact: true })
  const last = menu.getByRole("menuitem", { name: editors.batch.change, exact: true })
  await expect(first).toBeVisible()
  await expect(first).toBeFocused()
  await page.keyboard.press("End")
  await expect(last).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(menu).toBeHidden()
  await expect(page.locator("output")).toHaveText(editors.batch.change)
  await expect(trigger).toBeFocused()
  const show = page.getByRole("button", { name: ui.sidebar, exact: true })
  await show.press("Enter")
  const sheet = page.getByRole("dialog", { name: navigation.inbox })
  await expect(sheet).toBeVisible()
  await expect(sheet).toHaveAccessibleDescription(submissions.empty)
  await expect(sheet.getByRole("button", { name: ui.close })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await expect(show).toBeFocused()
  const hint = page.getByRole("button", { name: navigation.keys.title, exact: true })
  await page.keyboard.press("Tab")
  await expect(hint).toBeFocused()
  const popup = page.locator('[data-slot="tooltip-content"]')
  await expect(popup).toBeVisible()
  await expect(popup).toHaveText(key.enter)
  if (new URL(page.url()).searchParams.get("controls") === "shared") {
    await expect(page.getByRole("tooltip")).toHaveText(key.enter)
    await expect(hint).toHaveAccessibleDescription(key.enter)
  }
  await page.keyboard.press("Escape")
  await expect(popup).toBeHidden()
}

async function checkImages(page: Page, language: Language) {
  const slider = page.getByRole("slider", { name: catalogues[language].editors.variants.current })
  await expect(slider).toHaveAttribute("aria-valuenow", "50")
  for (const [key, value] of comparisonKeys) {
    await slider.press(key)
    await expect(slider).toHaveAttribute("aria-valuenow", value)
  }
  await slider.scrollIntoViewIfNeeded()
  const bounds = await slider.boundingBox()
  if (!bounds) throw new Error("Missing comparison slider")
  const middle = bounds.y + bounds.height / 2
  await page.mouse.move(bounds.x + bounds.width / 2, middle)
  await page.mouse.down()
  try {
    await page.mouse.move(bounds.x + bounds.width / 4, middle)
  } finally {
    await page.mouse.up()
  }
  await expect.poll(async () => Math.round(Number(await slider.getAttribute("aria-valuenow")))).toBe(25)
}

export async function checkControlEvents(page: Page, language: Language) {
  const { navigation, session, ui } = catalogues[language]
  const trail = page.getByRole("navigation", { name: ui.breadcrumb })
  await expect(trail.getByRole("link", { name: navigation.inbox })).toHaveAttribute("href", "#inbox")
  await expect(page.locator('[data-example="error-state"]').getByRole("alert")).toHaveText(session.title)
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50")
  await expect(page.getByRole("status", { name: ui.loading })).toBeVisible()
  await checkForm(page, language)
  const collapsible = page.locator('[data-example="collapsible"]')
  const expand = collapsible.getByRole("button", { name: ui.more })
  await expand.press("Enter")
  await expect(collapsible.getByText(navigation.keys.title)).toBeVisible()
  await expand.press("Space")
  await expect(collapsible.getByText(navigation.keys.title)).toBeHidden()
  const viewport = page.locator('[data-slot="scroll-area-viewport"]')
  await viewport.hover()
  await page.mouse.wheel(0, await viewport.evaluate(node => node.scrollHeight))
  await expect.poll(() => viewport.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
  await checkOverlays(page, language)
  await checkImages(page, language)
}
