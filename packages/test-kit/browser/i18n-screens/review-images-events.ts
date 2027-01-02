import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { expect, type Page } from "@playwright/test"

export async function exerciseImages(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const group = (name: string) => page.getByRole("group", { name, exact: true })
  const view = group(translate("editors.image.view"))
  const width = group(translate("editors.image.width"))
  const zoom = group(translate("editors.image.size"))
  const images = page.getByTestId("image-views")
  const warning = page.getByTestId("image-width-warning")
  await expect(images).toHaveAttribute("data-view", "side")
  await expect(warning).toHaveCount(0)

  for (const [value, name] of [
    ["stack", translate("editors.image.stack")],
    ["slider", translate("editors.image.slider")],
    ["fade", translate("editors.image.fade")],
    ["difference", translate("editors.image.difference")],
    ["side", translate("editors.side")],
  ] as const) {
    const button = view.getByRole("button", { name, exact: true })
    await button.click()
    await expect(button).toHaveAttribute("aria-pressed", "true")
    await expect(images).toHaveAttribute("data-view", value)
    if (value === "slider") await expect(page.getByTestId("image-drag-comparison")).toBeVisible()
    if (value === "fade") {
      const slider = group(translate("editors.image.fadeAmount")).getByRole("slider")
      const overlay = page.locator('[data-testid="image-layer"][data-side="b"]')
      await expect(slider).toBeVisible()
      await slider.press("End")
      await expect(slider).toHaveValue("100")
      await expect(overlay).toHaveCSS("opacity", "1")
      await slider.press("Home")
      await expect(slider).toHaveValue("0")
      await expect(overlay).toHaveCSS("opacity", "0")
    }
    if (value === "difference") await expect(page.getByTestId("image-difference")).toBeVisible()
  }
  await view.getByRole("button", { name: translate("editors.image.fade"), exact: true }).click()
  await expect(group(translate("editors.image.fadeAmount")).getByRole("slider")).toHaveValue(String(config.image.opacityPct))
  await view.getByRole("button", { name: translate("editors.side"), exact: true }).click()
  const original = zoom.getByRole("button", { name: "100%", exact: true })
  await original.click()
  await expect(original).toHaveAttribute("aria-pressed", "true")
  await width.getByRole("button", { name: translate("editors.pixels", { width: 960 }), exact: true }).click()
  await expect(warning).toContainText(translate("editors.image.widthMismatch"))
  await expect(warning).toContainText("948")
  await expect(page.getByTestId("image-shot")).toHaveCount(1)
  await width.getByRole("button", { name: translate("editors.pixels", { width: 640 }), exact: true }).click()
  await expect(page.getByTestId("image-shot")).toHaveCount(2)
  await expect(warning).toHaveCount(0)
  await exerciseDrawing(page)
}

async function exerciseDrawing(page: Page) {
  const size = page.viewportSize()
  if (!size) throw new Error("Missing image viewport")
  await page.setViewportSize({ width: size.width, height: 552 })
  await page.getByRole("button", { name: "200%", exact: true }).click()
  const draw = page.locator("[data-image-draw-toggle]")
  await page.mouse.move(1, 1)
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(draw).toBeFocused()
  await expect(draw).not.toHaveAttribute("data-popup-open")
  await page.keyboard.press("Enter")
  await expect(draw).toHaveAttribute("aria-pressed", "true")

  const image = page.getByTestId("image-shot").first()
  await image.evaluate(element => {
    const viewport = "[data-slot=scroll-area-viewport]"
    let scroller = element.closest(viewport)
    while (scroller && scroller.scrollHeight <= scroller.clientHeight) {
      scroller = scroller.parentElement?.closest(viewport) ?? null
    }
    if (!scroller) throw new Error("Missing scrollable image viewport")
    scroller.scrollTop = 230
  })
  const box = await image.boundingBox()
  if (!box) throw new Error("Missing magnified image")
  await page.mouse.move(box.x + box.width * 0.09, box.y + box.height * 0.23)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.22, box.y + box.height * 0.31, { steps: 4 })
  await page.mouse.up()

  const card = page.getByTestId("image-draft-card")
  const frame = page.locator("[data-mark-draft]")
  await expect(card.getByRole("textbox")).toBeFocused()
  const cardBox = await card.boundingBox()
  const frameBox = await frame.boundingBox()
  if (!cardBox || !frameBox) throw new Error("Missing draft or selection")
  expect(frameBox.y).toBeGreaterThanOrEqual(cardBox.y + cardBox.height)
  await page.keyboard.press("Escape")
  await expect(card).toHaveCount(0)
  await expect(draw).toBeFocused()
  await expect(draw).toHaveAttribute("aria-pressed", "false")
  await expect(draw).not.toHaveAttribute("data-popup-open")
}
