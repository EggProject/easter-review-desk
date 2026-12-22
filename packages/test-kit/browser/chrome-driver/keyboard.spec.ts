import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"
import { sampleBundle } from "../../../../docs/prototype/src/lib/sample-html.ts"
import { startStaticServer } from "../../src/browser/static-server.ts"
import { activateMugPlus, expectCartState, expectPinnedViewport, openCart } from "./cart.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))

async function checkCart(page: Page, folder: string, interactive: boolean) {
  const server = await startStaticServer(folder)
  try {
    await openCart(page, `${server.url}/index.html`)
    await expectPinnedViewport(page)
    if (interactive) await activateMugPlus(page)
    const checkState = async () => {
      if (interactive) return expectCartState(page)
      await expect(page.locator("[data-total]")).toHaveText("17 970 Ft")
      await expect(page.locator("[data-step]")).toHaveCount(0)
    }
    const colours = () => page.locator("body, header, .cart-row, .product span, #summary, button").evaluateAll(nodes =>
      nodes.map(node => {
        const style = getComputedStyle(node)
        return [style.backgroundColor, style.color]
      }))
    await checkState()
    const light = await colours()
    await page.emulateMedia({ colorScheme: "dark" })
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark")
    const dark = await colours()
    expect(dark).toHaveLength(light.length)
    dark.forEach((value, index) => { expect(value).not.toEqual(light[index]) })
    await checkState()
    await page.emulateMedia({ colorScheme: "light" })
    expect(await colours()).toEqual(light)
    await checkState()
  } finally {
    await server.close()
  }
}

for (const layout of ["old", "summary-right", "summary-below", "summary-sticky"] as const) {
  test(`the prototype ${layout} cart keeps its state when the colour scheme changes`, async ({ page }) => {
    const bundle = sampleBundle({ id: "chrome-driver", flavor: "prototype", layout })
    const folder = await mkdtemp(join(tmpdir(), "review-desk-cart-"))
    try {
      for (const [name, text] of Object.entries(bundle.files)) {
        await writeFile(join(folder, name), text)
      }
      await checkCart(page, folder, layout !== "old")
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })
}

test("the saved cart keeps focus and totals across colour scheme changes", async ({ page }) => {
  await checkCart(page, suiteFolder, true)
})
