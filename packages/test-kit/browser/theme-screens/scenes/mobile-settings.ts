import { expect, type Page } from "@playwright/test"
import { settleEnlargement } from "../../review-flows/ordinary-viewers/scenes.ts"
import { settings, type Pair } from "../config.ts"

export async function checkMobileSettings(page: Page, pair: Pair) {
  const size = page.viewportSize()
  if (!size) throw new Error("Missing mobile viewport")
  const toolbar = page.getByTestId("image-toolbar")
  const trigger = toolbar.getByRole("button", { name: /Egymás mellett/ })
  const sheet = page.getByRole("dialog", { name: "Képbeállítások" })
  const draw = toolbar.getByRole("button", { name: "Rajzolás", exact: true })
  const visible = toolbar.getByRole("button", { name: "Jelölések", exact: true })
  for (const width of [size.width, settings.narrowWidth]) {
    await page.setViewportSize({ width, height: size.height })
    await expect(trigger).toBeVisible()
    await expect(draw).toBeEnabled()
    await expect(visible).toBeVisible()
    expect(await toolbar.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    await trigger.click()
    await expect(sheet).toBeVisible()
    await settleEnlargement(page)
    expect(await sheet.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    const file = pair.folder + "-" + String(width) + ".png"
    await page.screenshot({ path: new URL("../../../../../docs/evidence/issue-533/mobile/" + file, import.meta.url).pathname })
    const select = async (label: string) => {
      const button = sheet.getByRole("button", { name: label, exact: true })
      await button.click()
      await expect(button).toHaveAttribute("aria-pressed", "true")
    }
    const widths = sheet.getByRole("group", { name: "Szélesség" })
    const original = widths.locator('[aria-pressed="true"]')
    const originalWidth = await original.innerText()
    const another = widths.locator('[aria-pressed="false"]').first()
    const nextWidth = await another.innerText()
    await select(nextWidth + " px")
    await select("100%")
    await expect(page.getByTestId("image-shot").first()).toHaveCSS("width", nextWidth + "px")
    await select("Illesztés")
    await select(originalWidth + " px")
    for (const [label, mode] of [
      ["Húzó", "slider"], ["Áttűnés", "fade"], ["Különbség", "difference"],
      ["Egymás alatt", "stack"], ["Egymás mellett", "side"],
    ] as const) {
      await select(label)
      await expect(page.getByTestId("image-views")).toHaveAttribute("data-view", mode)
    }
    await sheet.getByRole("button", { name: "Kész" }).click()
    await expect(sheet).toBeHidden()
    await visible.click()
    await expect(draw).toBeDisabled()
    await visible.click()
    await draw.click()
    await toolbar.getByRole("button", { name: "Mégse" }).click()
    await expect(draw).toHaveAttribute("aria-pressed", "false")
  }
}
