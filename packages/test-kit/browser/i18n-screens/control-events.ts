import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Locator, type Page } from "@playwright/test"
import { comparisonKeys } from "../../fixtures/i18n-screens/controls.ts"
import { catalogues } from "../app-routes/decision-language.ts"

async function measure(element: Locator, trigger?: Locator) {
  await expect(element).not.toHaveAttribute("data-starting-style")
  await expect(element).toHaveCSS("opacity", "1")
  const box = await element.evaluate(async node => {
    const opening = document.getAnimations().filter(animation => animation.effect?.getTiming().iterations !== Infinity)
    await Promise.allSettled(opening.map(animation => animation.finished))
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  })
  if (!trigger) return box
  const origin = await trigger.evaluate(node => {
    const { x, y } = node.getBoundingClientRect()
    return { x, y }
  })
  return { ...box, x: box.x - origin.x, y: box.y - origin.y }
}

async function invalidControl(element: Locator) {
  // Exercise the caller's public invalid state before and during keyboard focus.
  await element.evaluate(node => { node.setAttribute("aria-invalid", "true") })
  try {
    const appearance = () => element.evaluate(async node => {
      const style = getComputedStyle(node)
      await Promise.all(node.getAnimations().map(animation => animation.finished))
      return { border: style.borderColor, shadow: style.boxShadow === "none" ? "none" : "ring" }
    })
    const normal = await appearance()
    await element.page().keyboard.press("Tab")
    await expect(element).toBeFocused()
    const focused = await appearance()
    expect(focused.border).toBe(normal.border)
    expect(focused.shadow).toBe("ring")
    return { normal, focused }
  } finally {
    await element.evaluate(node => { node.removeAttribute("aria-invalid") })
  }
}

async function checkForm(page: Page, language: Language) {
  const { decision, signIn, navigation, editors } = catalogues[language]
  const email = page.getByRole("textbox", { name: signIn.email })
  const comment = page.getByRole("textbox", { name: decision.comment })
  const note = decision.comment + "\n" + decision.accept
  const choices = page.locator('[data-example="choices"]')
  const checkbox = choices.getByRole("checkbox", { name: navigation.all })
  const toggle = choices.getByRole("button", { name: decision.accept })
  const active = choices.getByRole("switch", { name: editors.batch.active })
  await page.keyboard.press("Tab")
  const invalid = []
  for (const field of [email, comment, checkbox, active, toggle]) invalid.push(await invalidControl(field))
  await page.locator('label[for="example-email"]').click()
  await expect(email).toBeFocused()
  await email.fill("desk@example.test")
  await comment.fill(note)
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
  return invalid
}

export async function checkMenuEscape(page: Page, onEscape: "refuse" | "target" | "none") {
  const { navigation, editors } = catalogues.en
  const trigger = page.getByRole("button", { name: navigation.decisions, exact: true })
  await trigger.press("Enter")
  const menu = page.getByRole("menu")
  const item = menu.getByRole("menuitem").first()
  await expect(item).toBeFocused()
  await page.keyboard.press("Escape")
  if (onEscape === "refuse") {
    await expect(menu).toBeVisible()
    await expect(trigger).toHaveAttribute("aria-expanded", "true")
    await expect(item).toBeFocused()
  } else {
    await expect(menu).toBeHidden()
    await expect(trigger).toHaveAttribute("aria-expanded", "false")
    await expect(trigger).not.toBeFocused()
    if (onEscape === "target") {
      await expect(page.getByRole("button", { name: editors.batch.change, exact: true })).toBeFocused()
    }
  }
}

async function checkOverlays(page: Page, language: Language) {
  const { decision, editors, key, navigation, ui, submissions } = catalogues[language]
  const trigger = page.locator('[data-example="dropdown-menu"]').getByRole("button")
  await trigger.press("Enter")
  const menu = page.getByRole("menu")
  const group = menu.getByRole("group", { name: navigation.decisions, exact: true })
  await expect(group.getByRole("menuitem")).toHaveCount(2)
  const first = menu.getByRole("menuitem", { name: decision.accept, exact: true })
  const last = menu.getByRole("menuitem", { name: editors.batch.change, exact: true })
  await expect(first).toBeVisible()
  await expect(first).toBeFocused()
  const menuBounds = await measure(menu, trigger)
  await page.keyboard.press("Escape")
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.press("Enter")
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
  const close = sheet.getByRole("button", { name: ui.close })
  await expect(close).toBeVisible()
  const sheetBounds = await measure(sheet)
  const closeBounds = await measure(close)
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
  await expect(show).toBeFocused()
  const hint = page.getByRole("button", { name: navigation.keys.title, exact: true })
  await page.keyboard.press("Tab")
  await expect(hint).toBeFocused()
  const popup = page.locator('[data-slot="tooltip-content"]')
  await expect(popup).toBeVisible()
  await expect(popup).toHaveText(key.enter)
  const tooltipBounds = await measure(popup, hint)
  if (new URL(page.url()).searchParams.get("controls") === "shared") {
    await expect(page.getByRole("tooltip")).toHaveText(key.enter)
    await expect(hint).toHaveAccessibleDescription(key.enter)
  }
  await page.keyboard.press("Escape")
  await expect(popup).toBeHidden()
  return { menuBounds, sheetBounds, closeBounds, tooltipBounds }
}

async function focusRing(element: Locator) {
  await element.focus()
  await expect(element).toBeFocused()
  const appearance = await element.evaluate(async node => {
    const style = getComputedStyle(node)
    await Promise.all(node.getAnimations().map(animation => animation.finished))
    // Tailwind pads its shadow list with transparent zero-width shadows.
    const rings = style.boxShadow.split(/(?<=px), /).filter(shadow => shadow.endsWith(" 3px"))
    return { rings, outline: style.outlineStyle, border: style.borderColor }
  })
  expect(appearance.rings).toHaveLength(1)
  return appearance
}

async function checkFocusRings(page: Page, viewport: Locator) {
  const slider = await focusRing(page.getByRole("slider"))
  const scroll = await focusRing(viewport)
  const badge = page.locator('[data-slot="badge"]')
  await badge.evaluate(node => { node.setAttribute("tabindex", "0") })
  try {
    const normal = await focusRing(badge)
    await badge.evaluate(node => { node.setAttribute("aria-invalid", "true") })
    return { slider, scroll, normal, invalid: await focusRing(badge) }
  } finally {
    await badge.evaluate(node => {
      node.removeAttribute("tabindex")
      node.removeAttribute("aria-invalid")
    })
  }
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
  const beforeDrag = await slider.getAttribute("aria-valuenow")
  if (beforeDrag === null) throw new Error("Missing comparison value")
  await page.mouse.down()
  try {
    await page.mouse.move(bounds.x + bounds.width / 4, middle)
  } finally {
    await page.mouse.up()
  }
  await expect(slider).not.toHaveAttribute("aria-valuenow", beforeDrag)
  expect(Math.round(Number(await slider.getAttribute("aria-valuenow")))).toBe(25)
}

export async function checkControlEvents(page: Page, language: Language) {
  const { navigation, session, ui } = catalogues[language]
  const trail = page.getByRole("navigation", { name: ui.breadcrumb })
  await expect(trail.getByRole("link", { name: navigation.inbox })).toHaveAttribute("href", "#inbox")
  await expect(page.locator('[data-example="error-state"]').getByRole("alert")).toHaveText(session.title)
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50")
  await expect(page.getByRole("status", { name: ui.loading })).toBeVisible()
  const fields = await checkForm(page, language)
  const collapsible = page.locator('[data-example="collapsible"]')
  const expand = collapsible.getByRole("button", { name: ui.more })
  await expand.press("Enter")
  await expect(collapsible.getByText(navigation.keys.title)).toBeVisible()
  await expand.press("Space")
  await expect(collapsible.getByText(navigation.keys.title)).toBeHidden()
  const viewport = page.locator('[data-slot="scroll-area-viewport"]')
  await viewport.hover()
  const movement = await viewport.evaluateHandle(node => ({
    scrolled: new Promise<number>(resolve => {
      node.addEventListener("scroll", () => { resolve(node.scrollTop) }, { once: true })
    }),
  }))
  try {
    await page.mouse.wheel(0, await viewport.evaluate(node => node.scrollHeight))
    expect(await movement.evaluate(({ scrolled }) => scrolled)).toBeGreaterThan(0)
  } finally {
    await movement.dispose()
  }
  const overlays = await checkOverlays(page, language)
  const rings = await checkFocusRings(page, viewport)
  await checkImages(page, language)
  return { fields, overlays, rings }
}
