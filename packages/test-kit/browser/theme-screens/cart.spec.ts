import { expect, test as raw, type Page } from "@playwright/test"
import { viewers } from "../../goldens/extension-flows/scenes.ts"
import { variantsScene } from "../../goldens/extension-flows/variants.ts"
import { bridgeTest } from "../extension-flows/chrome.ts"
import { pairs, settings } from "./config.ts"
import { showFrames, showVariants } from "./scenes/html.ts"

const [single, comparison] = viewers

function deskButton(page: Page, dark: boolean) {
  return page.getByRole("button", { name: dark ? "Sötét" : "Világos", exact: true })
}

function htmlButton(page: Page, dark: boolean) {
  return page.getByRole("group", { name: "HTML-oldal színsémája" })
    .getByRole("button", { name: dark ? "Sötét HTML-oldal" : "Világos HTML-oldal" })
}

async function checkCart(page: Page, deskDark: boolean, htmlDark: boolean, count: number) {
  await expect(page.locator("html")).toHaveAttribute("data-mode", deskDark ? "dark" : "light")
  await expect(deskButton(page, deskDark)).toHaveAttribute("aria-pressed", "true")
  await expect(htmlButton(page, htmlDark)).toHaveAttribute("aria-pressed", "true")
  await expect(htmlButton(page, !htmlDark)).toHaveAttribute("aria-pressed", "false")
  const frames = page.locator("iframe")
  await expect(frames).toHaveCount(count)
  for (let index = 0; index < count; index++) {
    const frame = frames.nth(index).contentFrame()
    await expect(frame.locator("body")).toHaveCSS("background-color", htmlDark ? "rgb(16, 25, 24)" : "rgb(243, 244, 246)")
    const product = frame.getByText("Kerámia bögre", { exact: true })
    await expect(frame.locator("#row-mug")).toHaveCSS("background-color", htmlDark ? "rgb(29, 44, 42)" : "rgb(255, 255, 255)")
    for (const text of [product, frame.locator("[data-total]")]) {
      await expect(text).toBeVisible()
      await expect(text).toHaveCSS("color", htmlDark ? "rgb(240, 247, 245)" : "rgb(34, 34, 34)")
    }
  }
}

raw.describe.configure({ mode: "parallel" })
for (const pair of pairs) {
  const dark = pair.mode === "dark"
  const test = bridgeTest(pair, [settings.rasterFlag]).extend<{ cart: Page }>({
    cart: async ({ chrome, deskUrl, seed }, use) => {
      const id = seed.ids.get(single.key)
      if (!id) throw new Error("Missing HTML review " + single.key)
      const page = await chrome.open(deskUrl, deskUrl + "/?review=" + id)
      await showFrames(page, single.frames)
      await expect(htmlButton(page, dark)).toHaveAttribute("aria-pressed", "true")
      // Keep the Desk mode explicit while Chrome resolves each frame's own scheme.
      await deskButton(page, dark).click()
      await page.emulateMedia({ colorScheme: null })
      await checkCart(page, dark, dark, single.frames)
      await use(page)
    },
  })

  test(pair.folder + " cart quantities survive keyboard scheme changes", async ({ cart }) => {
    const frame = cart.frameLocator("iframe")
    const mug = frame.locator("#row-mug")
    async function checkPrice(quantity: string, subtotal: string, total: string) {
      await expect(mug.locator("[data-quantity]")).toHaveText(quantity)
      await expect(mug.locator("[data-row-total]")).toHaveText(subtotal)
      await expect(frame.locator("[data-total]")).toHaveText(total)
    }
    await checkPrice("1", "3 490 Ft", "17 970 Ft")
    const original = await frame.locator("body").evaluateHandle(body => body.ownerDocument)
    try {
      await mug.locator('[data-step="1"]').click()
      await checkPrice("2", "6 980 Ft", "21 460 Ft")
      for (const htmlDark of [!dark, dark]) {
        await htmlButton(cart, htmlDark).press("Space")
        await checkCart(cart, dark, htmlDark, single.frames)
        expect(await original.evaluate(doc => doc === document)).toBe(true)
        await checkPrice("2", "6 980 Ft", "21 460 Ft")
        await mug.locator('[data-step="-1"]').click()
        await checkPrice("1", "3 490 Ft", "17 970 Ft")
        await mug.locator('[data-step="1"]').click()
        await checkPrice("2", "6 980 Ft", "21 460 Ft")
      }
    } finally {
      await original.dispose()
    }
  })

  test(pair.folder + " each HTML review takes the current Desk mode and shares one switch", async ({ cart, seed }) => {
    await deskButton(cart, !dark).click()
    await checkCart(cart, !dark, dark, single.frames)
    for (const key of [comparison.key, variantsScene.key]) {
      const review = seed.snapshot.reviews.find(item => item.id === key)
      if (!review) throw new Error("Missing HTML review " + key)
      await cart.keyboard.press("Control+k")
      const palette = cart.getByRole("dialog", { name: "Keresés" })
      // Chrome routes a click by the last drawn frame. Until the palette is drawn, the HTML page
      // under it gets the click. Keys follow the focus instead.
      const field = palette.getByPlaceholder("Keresés...")
      await expect(field).toBeFocused()
      await field.fill(review.title)
      await expect(palette.getByRole("option", { name: review.title, exact: true })).toHaveAttribute("aria-selected", "true")
      await field.press("Enter")
      await expect(palette).toBeHidden()
      const paired = key === comparison.key
      if (paired) await showFrames(cart, comparison.frames)
      else await showVariants(cart)
      const layouts = paired ? ["old", "summary-right"] : variantsScene.layouts
      for (const [index, layout] of layouts.entries()) {
        await expect(cart.locator("iframe").nth(index).contentFrame().locator("body")).toHaveClass(layout)
      }
      await checkCart(cart, !dark, !dark, layouts.length)
      await htmlButton(cart, dark).click()
      await checkCart(cart, !dark, dark, layouts.length)
    }
  })
}
