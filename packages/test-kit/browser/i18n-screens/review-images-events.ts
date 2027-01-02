import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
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
}
