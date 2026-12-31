import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config } from "@easter-review-desk/browser-harness/config"
import { suite } from "@easter-review-desk/test-fixtures/browser/server-restart/config"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { expectCleanViewer, expectScreen, imageHash, openReviewFromInbox, waitForInboxRows } from "../app-routes/reads.ts"
import { PREVIEW_SELECTOR, readSelectedId, readSidebar } from "../inbox/read.ts"
import { send } from "./clients.ts"
import { withServer } from "./server.ts"

const evidence = new URL(`../../../../docs/evidence/${suite.restartDirectory}`, import.meta.url)

async function selectPreview(page: Page, saved: Awaited<ReturnType<typeof send>>["saved"]) {
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, [saved.id])
  const row = page.locator(`#inbox-row-${saved.id}`)
  await row.click()
  expect(await rendered(page, () => readSelectedId(page), matches(saved.id))).toBe(saved.id)
  expect(await rendered(page, async () => (await readSidebar(page)).entries.find(({ label }) => label === "Várakozók")?.count, matches("1"))).toBe("1")
  const rowTitle = row.locator('[data-slot="item-title"]')
  await expect(rowTitle).toHaveText(saved.title)
  const preview = page.locator(PREVIEW_SELECTOR)
  await expect(preview.getByRole("heading", { name: saved.title, exact: true })).toBeVisible()
  const images = preview.locator("img")
  await expect(images).toHaveCount(saved.hashes.length)
  const hashes = await Promise.all((await images.all()).map(async (image) => {
    await expect(image).toBeVisible()
    return imageHash(image)
  }))
  const observed = { id: await readSelectedId(page), title: await rowTitle.innerText(), hashes }
  expect(observed).toEqual(saved)
  return observed
}


test("keeps the only waiting review and its preview after restarting the production server", async ({ page }, info) => {
  await withServer(async (origin, restart, folder) => {
    await authenticate(page.context(), origin)
    const { saved, readAfterRestart } = await send(origin, info.outputPath("."), folder)
    expect((await page.goto(origin))?.ok()).toBe(true)
    const before = await selectPreview(page, saved)
    await restart()
    await readAfterRestart()
    expect((await page.reload())?.ok()).toBe(true)
    const after = await selectPreview(page, saved)
    expect(after).toEqual(before)
    console.log(JSON.stringify({ http: { send: "closed", get: "closed" }, before, after }))
    expect(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([
      config.browser.viewport.width, config.browser.viewport.height, config.browser.deviceScaleFactor,
    ])
    await page.evaluate(async () => { await document.fonts.ready })
    await mkdir(evidence, { recursive: true })
    await page.screenshot({ path: fileURLToPath(new URL("server-restart.png", evidence)), scale: config.rendering.scale, animations: config.rendering.animations })
    await openReviewFromInbox(page, saved.id)
    await expectCleanViewer(page, saved.title)
    await expect(page.getByTestId("image-viewer")).toBeVisible()
  })
})
