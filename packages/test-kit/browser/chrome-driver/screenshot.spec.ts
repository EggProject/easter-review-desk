import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { startStaticServer } from "../../src/browser/static-server.ts"
import { activateMugPlus, openCart } from "./cart.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const evidenceFolder = new URL("../../../../docs/evidence/issue-18/", import.meta.url)
const evidenceImage = new URL("driver.png", evidenceFolder)

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

async function openGoldenState(page: Page, url: string): Promise<void> {
  await openCart(page, url)
  await activateMugPlus(page)
}

test("renders the same picture twice and matches the recorded golden", async ({ page }) => {
  const server = await startStaticServer(suiteFolder)
  try {
    await openGoldenState(page, `${server.url}/index.html`)
    const first = await page.screenshot()
    await openGoldenState(page, `${server.url}/index.html`)
    const second = await page.screenshot()
    expect(sha256(first)).toBe(sha256(second))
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

test("writes the evidence screenshot", async ({ page }, testInfo) => {
  const server = await startStaticServer(suiteFolder)
  try {
    await openGoldenState(page, `${server.url}/index.html`)
    const image = await page.screenshot()
    await mkdir(evidenceFolder, { recursive: true })
    await writeFile(evidenceImage, image)
    const golden = await readFile(testInfo.snapshotPath("cart.png", { kind: "screenshot" }))
    expect(sha256(image)).toBe(sha256(golden))
  } finally {
    await server.close()
  }
})
