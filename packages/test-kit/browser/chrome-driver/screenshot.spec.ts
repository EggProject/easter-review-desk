import { config } from "./config.ts"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { startStaticServer } from "../../src/browser/static-server.ts"
import { activateMugPlus, expectCartState, openCart } from "./cart.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const evidenceFolder = new URL(config.evidenceDirectory, import.meta.url)
const evidenceImage = new URL("driver.png", evidenceFolder)

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

async function openGoldenState(page: Page, url: string): Promise<void> {
  await openCart(page, url)
  await page.evaluate(() => new Promise<void>(resolve => {
    const paint = new PerformanceObserver(entries => {
      if (!entries.getEntriesByName("first-contentful-paint").length) return
      paint.disconnect()
      resolve()
    })
    paint.observe({ type: "paint", buffered: true })
  }))
  await activateMugPlus(page)
  await expectCartState(page)
}

test("renders the same picture twice and matches the recorded golden", async ({ page }, testInfo) => {
  const server = await startStaticServer(suiteFolder)
  try {
    const golden = await readFile(testInfo.snapshotPath("cart.png", { kind: "screenshot" }))
    const render = async () => {
      await openGoldenState(page, `${server.url}/index.html`)
      const image = await page.screenshot()
      expect(sha256(image)).toBe(sha256(golden))
      return image
    }
    const first = await render()
    const second = await render()
    expect(first.equals(second)).toBe(true)
    await expect(page).toHaveScreenshot("cart.png")
  } finally {
    await server.close()
  }
})

test("detects a deliberately changed region", async ({ page }) => {
  const server = await startStaticServer(suiteFolder)
  try {
    await openGoldenState(page, `${server.url}/index.html`)
    await page.evaluate(() => {
      const header = document.querySelector("header")
      if (!(header instanceof HTMLElement)) {
        throw new Error("cart header is missing")
      }
      header.style.background = "#ff0000"
    })
    await expect(expect(page).toHaveScreenshot("cart.png")).rejects.toThrow(/are different/)
  } finally {
    await server.close()
  }
})

test("the committed evidence screenshot equals a fresh render", async ({ page }, testInfo) => {
  const server = await startStaticServer(suiteFolder)
  try {
    await openGoldenState(page, `${server.url}/index.html`)
    const image = await page.screenshot()
    const golden = await readFile(testInfo.snapshotPath("cart.png", { kind: "screenshot" }))
    const evidence = await readFile(evidenceImage)
    expect(sha256(image)).toBe(sha256(golden))
    expect(sha256(image)).toBe(sha256(evidence))
  } finally {
    await server.close()
  }
})
