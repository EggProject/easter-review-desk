import { matches, rendered } from "../../src/browser/rendered.ts"
import { config as shared } from "../../src/config.ts"
import { suite } from "./config.ts"
import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"
import {
  goldenFile,
  isImageVariantsGolden,
  type ImageVariantsGolden,
} from "./golden.ts"

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  return typeof Object.entries(value).find(([key]) => key === "url")?.[1] === "string"
}

let service: StartedService | undefined
let baseUrl = ""
let golden: ImageVariantsGolden

test.beforeAll(async () => {
  service = await startService(
    "packages/test-kit/browser/image-variants/serve.ts"
  )
  if (!isServeLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  baseUrl = service.line.url
  const value: unknown = JSON.parse(await readFile(goldenFile, "utf8"))
  if (!isImageVariantsGolden(value)) {
    throw new Error("the image variants golden is invalid")
  }
  golden = value
})

test.afterAll(async () => {
  await service?.stop()
})

async function openGrid(page: Page): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: shared.rendering.colorScheme })
  await page.goto(`${baseUrl}/?review=r-carousel`)
  await page.waitForSelector(
    '[data-testid="variants-fixture"][data-ready="true"]'
  )
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában: Ezt választom" })
  ).toBeVisible()
}

test("matches the golden grid scene: four images, exactly one recommendation at the golden viewport", async ({
  page,
}) => {
  const viewport = page.viewportSize()
  if (viewport === null) throw new Error("missing viewport size")
  expect(viewport.width).toBe(golden.viewport.width)
  expect(viewport.height).toBe(golden.viewport.height)
  const ratio = await page.evaluate(() => window.devicePixelRatio)
  expect(ratio).toBe(golden.viewport.deviceScaleFactor)

  await openGrid(page)
  await expect(page.locator("[data-slot='card'] img")).toHaveCount(
    golden.grid.images
  )
  await expect(page.locator("[data-slot='card-title']")).toHaveText(
    golden.grid.titles
  )
  await expect(
    page.locator("[data-slot='card'] [data-slot='badge']").filter({
      hasText: /^Javasolt$/,
    })
  ).toHaveCount(golden.grid.recommended)
  for (const title of golden.grid.titles.slice(1)) {
    const choose = page.getByRole("button", { name: `${title}: Ezt választom` })
    await expect(choose).toBeVisible()
    await expect(choose).toBeEnabled()
  }
})

test("matches the golden first enlargement: two images and the handle over the current state", async ({
  page,
}) => {
  await openGrid(page)
  await page
    .getByRole("button", { name: `${golden.compare.option} nagyítása` })
    .click()
  const window = page.getByRole("dialog")
  await expect(window).toBeVisible()
  await expect(
    window.getByRole("heading", { name: golden.compare.option })
  ).toBeVisible()

  const slider = page.getByRole("slider", { name: "Képek összehasonlítása" })
  await expect(slider).toBeVisible()
  await expect(
    window.locator("[data-slot='compare-slider-before'] img, [data-slot='compare-slider-after'] img")
  ).toHaveCount(golden.compare.images)
  await expect(
    window.locator("[data-slot='compare-slider-handle']")
  ).toHaveCount(1)
  const labels = await window
    .locator("[data-slot='compare-slider-label']")
    .allTextContents()
  expect(labels).toEqual(golden.compare.labels)
})

test("matches the golden B enlargement with marking: one markable image and the golden draft text", async ({
  page,
}) => {
  await openGrid(page)
  await page
    .getByRole("button", { name: `${golden.mark.option} nagyítása` })
    .click()
  const window = page.getByRole("dialog")
  await expect(window).toBeVisible()

  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  const standalone = window.locator("img")
  await expect(standalone).toHaveCount(golden.mark.images)
  await expect(standalone).toHaveAttribute("src", golden.mark.src)
  expect(await rendered(standalone, () =>
      standalone.evaluate(
        (image) =>
          image instanceof HTMLImageElement &&
          image.complete &&
          image.naturalWidth > 0
      ), matches(true)))
    .toBe(true)
  const box = await standalone.boundingBox()
  if (box === null) throw new Error("missing the B variant picture")
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.3)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.7, {
    steps: suite.drawSteps,
  })
  await page.mouse.up()

  const note = page.getByRole("textbox", { name: "Mit látsz itt?" })
  await expect(note).toBeVisible()
  await note.fill(golden.mark.note)
  await expect(note).toHaveValue(golden.mark.note)
  const draft = await page.evaluate(() => {
    const element = document.querySelector<HTMLElement>("[data-mark-draft]")
    if (!element) return null
    return {
      left: element.style.left,
      top: element.style.top,
      width: element.style.width,
      height: element.style.height,
    }
  })
  expect(draft).toEqual({ left: "10%", top: "30%", width: "30%", height: "40%" })
  await expect(note).toHaveValue(golden.mark.note)
  await expect(
    window.getByRole("button", { name: `1. jelölés, ${golden.mark.option}` })
  ).toBeVisible()
})
