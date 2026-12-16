import { createHash } from "node:crypto"
import { mkdir, readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Locator, type Page } from "@playwright/test"

const evidence = new URL("../../../../docs/evidence/issue-59/", import.meta.url)
const published = new URL("../../../../docs/artifact/site/img/bovitmeny-jeloles-kep.png", import.meta.url)

export async function captureReference(page: Page, rect: { x: number; y: number; width: number; height: number }) {
  const session = await page.context().newCDPSession(page)
  try {
    // Chrome can drop the iframe offset for the next pointer event after a clipped screenshot.
    const { data } = await session.send("Page.captureScreenshot", { format: "png" })
    return async () => {
      const crop = await page.evaluate(async ({ data, rect: { x, y, width, height } }) => {
        const image = new Image()
        image.src = `data:image/png;base64,${data}`
        await image.decode()
        const canvas = document.createElement("canvas")
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext("2d")
        if (!context) throw new Error("Canvas unavailable")
        context.drawImage(image, x, y, width, height, 0, 0, width, height)
        return canvas.toDataURL("image/png")
      }, { data, rect })
      return Buffer.from(crop.slice("data:image/png;base64,".length), "base64")
    }
  } finally {
    await session.detach()
  }
}

export async function publishedPictureSize(page: Page) {
  const bytes = await readFile(published)
  return page.evaluate(async (payload) => {
    const image = new Image()
    image.src = `data:image/png;base64,${payload}`
    await image.decode()
    return [image.naturalWidth, image.naturalHeight]
  }, bytes.toString("base64"))
}

export async function recordPicture(page: Page, name: string) {
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), scale: "css", animations: "disabled" })
}

export async function previewBytes(img: Locator) {
  await expect(img).toBeVisible()
  await expect(img).toHaveJSProperty("complete", true)
  const src = await img.getAttribute("src")
  if (!src?.startsWith("data:image/png;base64,")) throw new Error("Missing crop data URL")
  return Buffer.from(src.slice("data:image/png;base64,".length), "base64")
}

export function hash(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex")
}

export async function pixelSamples(page: Page, bytes: Buffer, points: readonly (readonly [number, number])[]) {
  return page.evaluate(async ({ payload, points }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${payload}`
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Canvas unavailable")
    context.drawImage(image, 0, 0)
    return points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data])
  }, { payload: bytes.toString("base64"), points })
}
