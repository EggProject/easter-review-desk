import { config as shared } from "@easter-review-desk/browser-harness/config"
import { config } from "./config.ts"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, readdir, rm, stat, unlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { activateMugPlus, expectCartState, expectPinnedViewport, openCart } from "../chrome-driver/cart.ts"
import { test } from "./cart-fixture.ts"
import { renderGoldens } from "./goldens.ts"
import { expectCartPicture } from "./picture.ts"

const goldenFolder = fileURLToPath(new URL("goldens/", import.meta.url))
const evidence = new URL(config.evidenceFile, import.meta.url)
const cartPicture = "cart.png"
const removedPicture = "removed.png"
const screenshot = { animations: shared.rendering.animations, caret: shared.caret, scale: shared.rendering.scale } as const

function hash(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex")
}

async function openUpdatedCart(page: Page, cartUrl: string): Promise<void> {
  await openCart(page, cartUrl)
  await expectPinnedViewport(page)
  await activateMugPlus(page)
  await expectCartState(page)
}

test("the cart keeps keyboard focus, updates prices and matches the golden on rerender", async ({ page, cartUrl }, testInfo) => {
  await openUpdatedCart(page, cartUrl)
  const first = await page.screenshot(screenshot)
  await openUpdatedCart(page, cartUrl)
  const actual = await page.screenshot(screenshot)
  const golden = testInfo.config.updateSnapshots === "all" ? first : await readFile(join(goldenFolder, cartPicture))
  await expectCartPicture(actual, golden, testInfo)
  expect(hash(actual)).toBe(hash(first))
  console.log(`summary-right cart SHA-256 ${hash(actual)}`)

  if (testInfo.config.updateSnapshots === "all") {
    await renderGoldens(goldenFolder, new Map([[cartPicture, () => Promise.resolve(actual)]]))
    await mkdir(new URL(".", evidence), { recursive: true })
    await writeFile(evidence, actual)
  }

  expect(hash(await readFile(evidence))).toBe(hash(golden))
})

test("a deliberate cart picture difference writes a PNG attachment", async ({ page, cartUrl }, testInfo) => {
  await openUpdatedCart(page, cartUrl)
  await page.addStyleTag({ content: "header { filter: invert(1); }" })
  const actual = await page.screenshot(screenshot)
  const golden = await readFile(join(goldenFolder, cartPicture))
  await expect(expectCartPicture(actual, golden, testInfo)).rejects.toThrow(/pixels .* are different/)
  expect((await stat(testInfo.outputPath("cart-diff.png"))).size).toBeGreaterThan(0)
  expect(testInfo.attachments).toContainEqual(expect.objectContaining({ name: "cart-diff", contentType: "image/png" }))
  await unlink(testInfo.outputPath("cart-diff.png"))
})

test("a failed golden render preserves prior hashes and success removes the orphan", async ({ page, cartUrl, context }) => {
  const folder = await mkdtemp(join(tmpdir(), "browser-smoke-goldens-"))
  try {
    const capture = () => page.screenshot(screenshot)
    await openCart(page, cartUrl)
    await renderGoldens(folder, new Map([[cartPicture, capture], [removedPicture, capture]]))
    const priorCart = hash(await readFile(join(folder, cartPicture)))
    const priorOrphan = hash(await readFile(join(folder, removedPicture)))

    await openUpdatedCart(page, cartUrl)
    const closed = await context.newPage()
    await closed.close()
    await expect(renderGoldens(folder, new Map([
      [cartPicture, capture],
      ["failed.png", () => closed.screenshot(screenshot)],
    ]))).rejects.toThrow(/has been closed/)
    expect(hash(await readFile(join(folder, cartPicture)))).toBe(priorCart)
    expect(hash(await readFile(join(folder, removedPicture)))).toBe(priorOrphan)
    expect((await readdir(folder)).sort()).toEqual([cartPicture, removedPicture])

    await renderGoldens(folder, new Map([[cartPicture, capture]]))
    expect(hash(await readFile(join(folder, cartPicture)))).not.toBe(priorCart)
    expect(await readdir(folder)).toEqual([cartPicture])
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
