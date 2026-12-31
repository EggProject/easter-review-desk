import { isCropMeasurements, isInteriorGolden, type InteriorGolden } from "./guards.ts"
import { isUrlLine as isServeLine } from "@easter-review-desk/browser-harness/guards"
import { assetUrl } from "../../../../scripts/browser/assets.ts"
import { evidencePath, suite } from "./config.ts"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const goldenFile = fileURLToPath(import.meta.resolve("@easter-review-desk/test-fixtures/server/media/images/interior-crop.json"))
const evidenceScreenshot = evidencePath(suite.evidence)

interface CropInput {
  readonly golden: InteriorGolden
  readonly formula: readonly number[]
}

declare global {
  interface Window {
    measureCrops(input: CropInput): Promise<unknown>
  }
}

// the crop fixture comes from this grid, so the browser side proves the corner pixel against the same formula
const gridPixel = (x: number, y: number): readonly [number, number, number, number] => [
  x % 256,
  y % 256,
  (7 * x + 13 * y + 128 * (x >> 8) + 64 * (y >> 8)) % 256,
  255,
]

test("decodes the served grid and the two crops on a canvas and compares every pixel", async ({ page }) => {
  const parsedGolden: unknown = JSON.parse(await readFile(goldenFile, "utf8"))
  if (!isInteriorGolden(parsedGolden)) throw new Error(`unexpected interior crop golden: ${goldenFile}`)
  const golden = parsedGolden
  const formula = gridPixel(399, 299)

  const service = await startService("apps/server/test/media/images/browser.ts")
  try {
    if (!isServeLine(service.line)) throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    const { url } = service.line
    await page.route(`${url}/probe/**`, async (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
      return route.fulfill({ response: await route.fetch({ url: assetUrl("image-crops", name) }) })
    })
    await page.goto(`${url}/probe/index.html`)

    const measured: unknown = await page.evaluate((input) => window.measureCrops(input), { golden, formula })
      .catch(async (cause: unknown) => {
        const images = (await page.requests()).filter((request) => request.resourceType() === "image")
        const details = await Promise.all(images.map(async (request) => {
          const response = request.existingResponse()
          if (!response) return `${request.url()}: ${request.failure()?.errorText ?? "no response"}`
          const status = `${request.url()}: HTTP ${String(response.status())}`
          return response.ok() ? status : `${status} ${await response.text()}`
        }))
        throw new Error(`Crop measurement failed:\n${details.join("\n")}`, { cause })
      })
    if (!isCropMeasurements(measured)) throw new Error(`unexpected measurements: ${JSON.stringify(measured)}`)

    expect(measured.sourceWidth, "the served grid width").toBe(400)
    expect(measured.sourceHeight, "the served grid height").toBe(300)
    expect(measured.interiorWidth, "the interior crop width matches the golden").toBe(golden.width)
    expect(measured.interiorHeight, "the interior crop height matches the golden").toBe(golden.height)
    expect(measured.interiorRgba, "every interior crop RGBA byte matches the golden").toEqual(golden.rgba)
    expect(measured.cornerWidth, "the bottom right crop width").toBe(1)
    expect(measured.cornerHeight, "the bottom right crop height").toBe(1)
    expect(measured.sourcePixel, "the source pixel at (399, 299) matches the grid formula").toEqual(formula)
    expect(measured.cornerRgba, "the bottom right crop RGBA bytes match the source pixel").toEqual(measured.sourcePixel)
    expect(measured.cornerRgba, "the bottom right crop RGBA bytes match the grid formula").toEqual(formula)

    await expect(page.locator("#source-size")).toHaveText("400 × 300 képpont")
    await expect(page.locator("#interior-size")).toHaveText(`${String(golden.width)} × ${String(golden.height)} képpont`)
    await expect(page.locator("#interior-state")).toHaveText("minden képpont egyezik az etalonnal")
    await expect(page.locator("#corner-size")).toHaveText("1 × 1 képpont")
    await expect(page.locator("#corner-pixel")).toHaveText(`RGBA: ${formula.join(", ")}`)
    await expect(page.locator("#corner-state")).toHaveText(
      "egyezik a forrás (399, 299) képpontjával és a rácsképlettel",
    )

    await page.screenshot({ path: evidenceScreenshot })
  } finally {
    await service.stop()
  }
})
