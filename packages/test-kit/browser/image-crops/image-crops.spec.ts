import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const goldenFile = fileURLToPath(new URL("../../../../apps/server/test/media/images/interior-crop.json", import.meta.url))
const evidenceScreenshot = fileURLToPath(
  new URL("../../../../docs/evidence/issue-27/image-crops.png", import.meta.url),
)

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  return typeof value === "object" && value !== null && "url" in value && typeof value.url === "string"
}

interface GoldenArea {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

function isGoldenArea(value: unknown): value is GoldenArea {
  return (
    typeof value === "object" &&
    value !== null &&
    "left" in value &&
    typeof value.left === "number" &&
    "top" in value &&
    typeof value.top === "number" &&
    "width" in value &&
    typeof value.width === "number" &&
    "height" in value &&
    typeof value.height === "number"
  )
}

interface InteriorGolden {
  readonly area: GoldenArea
  readonly width: number
  readonly height: number
  readonly rgba: readonly number[]
}

function isNumberArray(value: unknown): value is readonly number[] {
  if (!Array.isArray(value)) return false
  return value.every((entry: unknown) => typeof entry === "number")
}

function isInteriorGolden(value: unknown): value is InteriorGolden {
  return (
    typeof value === "object" &&
    value !== null &&
    "area" in value &&
    isGoldenArea(value.area) &&
    "width" in value &&
    typeof value.width === "number" &&
    "height" in value &&
    typeof value.height === "number" &&
    "rgba" in value &&
    isNumberArray(value.rgba)
  )
}

interface CropMeasurements {
  readonly sourceWidth: number
  readonly sourceHeight: number
  readonly interiorWidth: number
  readonly interiorHeight: number
  readonly interiorRgba: readonly number[]
  readonly cornerWidth: number
  readonly cornerHeight: number
  readonly cornerRgba: readonly number[]
  readonly sourcePixel: readonly number[]
}

function isCropMeasurements(value: unknown): value is CropMeasurements {
  return (
    typeof value === "object" &&
    value !== null &&
    "sourceWidth" in value &&
    typeof value.sourceWidth === "number" &&
    "sourceHeight" in value &&
    typeof value.sourceHeight === "number" &&
    "interiorWidth" in value &&
    typeof value.interiorWidth === "number" &&
    "interiorHeight" in value &&
    typeof value.interiorHeight === "number" &&
    "interiorRgba" in value &&
    isNumberArray(value.interiorRgba) &&
    "cornerWidth" in value &&
    typeof value.cornerWidth === "number" &&
    "cornerHeight" in value &&
    typeof value.cornerHeight === "number" &&
    "cornerRgba" in value &&
    isNumberArray(value.cornerRgba) &&
    "sourcePixel" in value &&
    isNumberArray(value.sourcePixel)
  )
}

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

  const service = await startService("apps/server/test/media/images/serve.ts")
  try {
    if (!isServeLine(service.line)) throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    const { url } = service.line
    await page.route(`${url}/probe/**`, (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
      return route.fulfill({ path: join(suiteFolder, name) })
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
