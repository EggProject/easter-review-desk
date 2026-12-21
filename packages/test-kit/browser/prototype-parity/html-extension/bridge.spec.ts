import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { parity, scale } from "../config.ts"
import { expect, type Page } from "@playwright/test"
import { launchChromeWithExtension } from "../../../src/browser/extension-loader.ts"
import { scene } from "../../../goldens/prototype-parity/html-extension/scenes.ts"
import { bridgeReady, bridgeTest, drawButton } from "./chrome.ts"
import { type FrameRead, readFrames, settledFrames, widthProblems } from "./frames.ts"
import { prototypeAt, prototypeFile } from "./reference.ts"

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
  const png = await page.screenshot(parity.screenshot)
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

test("the fresh extension serves the prototype and the product capture at DPR 2", async ({ chrome, prototypeOrigin, deskUrl, seed }) => {
  const reference = await readSide(await chrome.open(prototypeOrigin, prototypeAt(prototypeOrigin, key)))
  const result = await readSide(await chrome.open(deskUrl, productUrl(deskUrl, seed.ids)))
  console.log("bridge", JSON.stringify({ reference, result }))
  expect(reference.dpr).toBe(scale)
  expect(reference.png).toEqual(scene.png)
  expect(reference.alerts).toEqual([0, 0])
  expect(widthProblems(reference.frames, "fit", 1)).toEqual([])
  for (const { picture } of [reference, result]) {
    expect(picture.width).toBeGreaterThan(0)
    expect(picture.height).toBe(picture.visible * scale)
  }
  expect(result).toEqual(reference)
})

// Each control removes one condition of the bridge, and the checks above have to see it.
test("a prototype file URL has no bridge", async ({ chrome, prototypeOrigin }) => {
  const page = await chrome.open(prototypeOrigin, prototypeFile(key))
  await expect(page.getByText(missing, { exact: true })).toBeVisible()
  await expect(drawButton(page)).toBeDisabled()
})

test("the extension refuses the other origin in independent Desk and prototype profiles", async ({
  chrome, referenceChrome, prototypeOrigin, deskUrl, seed,
}) => {
  const reference = await referenceChrome.open(deskUrl, prototypeAt(prototypeOrigin, key))
  const product = await chrome.open(prototypeOrigin, productUrl(deskUrl, seed.ids))
  for (const page of [reference, product]) {
    await expect(page.getByText(refused, { exact: true })).toBeVisible()
    await expect(drawButton(page)).toBeDisabled()
  }
})

test("an emulated DPR 2 without the native scale halves the frame document", async ({ extension, prototypeOrigin }) => {
  const loaded = await launchChromeWithExtension(extension, scale)
  try {
    const page = await loaded.context.newPage()
    await page.goto(prototypeAt(prototypeOrigin, key))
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
