import { rendered, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { flows, scale } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { expect, type Page } from "@playwright/test"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { bridge } from "../../goldens/extension-flows/prototype.ts"
import { scene } from "../../goldens/extension-flows/scenes.ts"
import { bridgeReady, bridgeTest, drawButton } from "./chrome.ts"
import { type FrameRead, readFrames, settledFrames, widthProblems } from "./frames.ts"
import { pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"

const test = bridgeTest()
const key = "r-cart-html"
const missing = "A jelöléshez bővítmény kell"
const refused = "A bővítmény ezt a címet nem szolgálja ki"
const preview = (page: Page) => page.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })

function productUrl(deskUrl: string, ids: ReadonlyMap<string, string>) {
  const id = ids.get(key)
  if (!id) throw new Error(`Missing product review for ${key}`)
  return `${deskUrl}/?review=${id}`
}

// The ready bridge, the real page scale, every frame document as wide as its frame and the uncropped PNG.
async function readReady(page: Page) {
  await bridgeReady(page)
  const frames = await settledFrames(page, "fit", 1)
  const png = await page.screenshot(flows.screenshot)
  return {
    dpr: await page.evaluate(() => devicePixelRatio),
    frames,
    png: { width: png.readUInt32BE(16), height: png.readUInt32BE(20) },
    alerts: [await page.getByText(missing, { exact: true }).count(), await page.getByText(refused, { exact: true }).count()],
  }
}

// One real capture through the extension: the apron plus of issue line 501, its picture before saving.
async function captureApron(page: Page) {
  await drawButton(page).click()
  // The frame runs past the window bottom, so the crop ends there: its device height is twice the visible part.
  // Measured before the click, as the loaded picture scrolls the form into view.
  const visible = await page.locator("iframe").evaluate((frame) =>
    Math.min(innerHeight, frame.getBoundingClientRect().bottom) - frame.getBoundingClientRect().top - frame.clientTop)
  await page.frameLocator("iframe").locator('#row-apron [data-step="1"]').click()
  await expect(preview(page)).toBeVisible()
  const picture = await preview(page).evaluate(async (image) => {
    if (!(image instanceof HTMLImageElement)) throw new Error("Expected the capture picture")
    await image.decode()
    return { width: image.naturalWidth, height: image.naturalHeight }
  })
  return { ...picture, visible }
}

async function readSide(page: Page) {
  const ready = await readReady(page)
  return { ...ready, picture: await captureApron(page) }
}

test("the fresh extension serves the product capture at DPR 2", async ({ chrome, deskUrl, seed }) => {
  const result = await readSide(await chrome.open(deskUrl, productUrl(deskUrl, seed.ids)))
  console.log("bridge", JSON.stringify({ result }))
  expect(result.dpr).toBe(scale)
  expect(result.png).toEqual(scene.png)
  expect(result.alerts).toEqual([0, 0])
  expect(widthProblems(result.frames, "fit", 1)).toEqual([])
  expect(result.picture.width).toBeGreaterThan(0)
  expect(result.picture.height).toBe(result.picture.visible * scale)
  expect(result).toEqual(bridge)
})

// Each control removes one condition of the bridge, and the checks above have to see it.
test("the extension cannot serve file URLs and a Desk without the extension has no bridge", async ({ chrome, page, deskUrl, seed }) => {
  const options = await chrome.context.newPage()
  await options.goto(`chrome-extension://${chrome.extensionId}/options.html`)
  // Chrome grants unpacked extensions file access, but its wildcard content-script scheme covers only HTTP and HTTPS.
  expect(await options.evaluate("[...new Set(chrome.runtime.getManifest().content_scripts.flatMap(script => script.matches))]"))
    .toEqual(["*://*/*"])

  await page.goto(productUrl(deskUrl, seed.ids))
  await expect(page.getByText(missing, { exact: true })).toBeVisible()
  await expect(drawButton(page)).toBeDisabled()
})

test("the extension refuses the other origin in independent Desk profiles", async ({
  chrome, otherChrome, otherDeskUrl, deskUrl, seed,
}) => {
  const reference = await otherChrome.open(deskUrl, productUrl(otherDeskUrl, seed.ids))
  const product = await chrome.open(otherDeskUrl, productUrl(deskUrl, seed.ids))
  for (const page of [reference, product]) {
    await expect(page.getByText(refused, { exact: true })).toBeVisible()
    await expect(drawButton(page)).toBeDisabled()
  }
})

test("an emulated DPR 2 without the native scale halves the frame document", async ({ extension, deskUrl, seed }) => {
  const loaded = await launchChromeWithExtension(extension, scale)
  try {
    await pinChrome(loaded)
    const page = await loaded.context.newPage()
    await page.goto(productUrl(deskUrl, seed.ids))
    await expect(page.frameLocator("iframe").locator("#summary")).toBeVisible()
    let reads: FrameRead[] = []
    expect(await rendered(page, async () => {
      reads = await readFrames(page)
      const frame = reads[0]
      if (!frame || frame.frameWidth <= 0) return false
      return frame.dpr === scale && frame.width === Math.round(frame.frameWidth / scale)
    }, sameValue(true))).toBe(true)
    console.log("emulated", JSON.stringify(reads))
    expect(widthProblems(reads, "fit", 1)).toEqual([expect.stringMatching(/^frame 0: document \d+ in a /)])
  } finally {
    await loaded.close()
  }
})
