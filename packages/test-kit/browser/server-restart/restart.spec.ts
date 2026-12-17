import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { chromium, expect, test, type Page } from "@playwright/test"
import { expectCleanViewer, expectScreen, imageHash, openReviewFromInbox, waitForInboxRows } from "../app-routes/reads.ts"
import { PREVIEW_SELECTOR, readSelectedId, readSidebar } from "../inbox/read.ts"
import { withProfile } from "../desk-open/profile.ts"
import { buildExtension, deskPage } from "../review-send/desk.ts"
import { readAfterRestart, send } from "./clients.ts"
import { withServer } from "./server.ts"

const evidence = new URL("../../../../docs/evidence/issue-35/", import.meta.url)

async function selectPreview(page: Page, saved: Awaited<ReturnType<typeof send>>) {
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, [saved.id])
  const row = page.locator(`#inbox-row-${saved.id}`)
  await row.click()
  await expect.poll(() => readSelectedId(page)).toBe(saved.id)
  await expect.poll(async () => (await readSidebar(page)).entries.find(({ label }) => label === "Várakozók")?.count).toBe("1")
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

test.beforeAll(buildExtension)

test("keeps the only waiting review and its preview after restarting the production server", async () => {
  await withServer(async (origin, restart) => withProfile(async (profile, connect) => {
    const saved = await send(origin, profile)
    const browser = await connect()
    console.log(`Headed browser: ${chromium.executablePath()} (${browser.version()})`)
    const page = await deskPage(browser)
    expect((await page.goto(origin))?.ok()).toBe(true)
    const before = await selectPreview(page, saved)
    await restart()
    await readAfterRestart(origin, saved)
    expect((await page.reload())?.ok()).toBe(true)
    const after = await selectPreview(page, saved)
    expect(after).toEqual(before)
    console.log(JSON.stringify({ stdio: { send: "closed", get: "closed" }, before, after }))
    expect(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([1440, 900, 2])
    await page.evaluate(async () => { await document.fonts.ready })
    await mkdir(evidence, { recursive: true })
    await page.screenshot({ path: fileURLToPath(new URL("server-restart.png", evidence)), scale: "device", animations: "disabled" })
    await openReviewFromInbox(page, saved.id)
    await expectCleanViewer(page, saved.title)
    await expect(page.getByTestId("image-viewer")).toBeVisible()
  }))
})
