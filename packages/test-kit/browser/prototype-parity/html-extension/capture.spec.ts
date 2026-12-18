import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, type Locator, type Page } from "@playwright/test"
import { productColors, rawCapture, rawScene, type Rgba, type Sample } from "../../../goldens/prototype-parity/html-extension/capture.ts"
import { launchChromeWithExtension } from "../../../src/browser/extension-loader.ts"
import { configureDesk } from "../../live-page-submit/harness.ts"
import { test as captureTest } from "../../html-mark-capture/fixture.ts"
import { captureReference, hash, previewBytes } from "../../html-mark-capture/pictures.ts"
import { differences, pixels, type Raster } from "../shared/compare.ts"

const test = captureTest.extend({
  chromePage: async ({ desk, buildExtension }, use) => {
    const chrome = await launchChromeWithExtension(buildExtension, 1)
    try {
      await configureDesk(chrome.context, chrome.extensionId, desk.origin)
      const page = await chrome.context.newPage()
      await page.emulateMedia({ colorScheme: "light" })
      await page.setViewportSize({ width: 1400, height: 1300 })
      await use(page)
    } finally {
      await chrome.close()
    }
  },
})

const evidence = join(import.meta.dirname, "../../../../../docs/evidence/issue-83/html-extension")
const published = join(import.meta.dirname, "../../../../../", rawCapture.published)

const word = ([r, g, b, a]: Rgba) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
const iframeOf = (page: Page) => page.locator('[data-html-pane="a"] iframe')
const preview = (page: Page) => page.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })

// The names of the samples whose pixel is not the expected one: a missing row, scrollbar or drawn frame.
function contentProblems(raster: Raster, samples: readonly Sample[]) {
  return samples.flatMap(({ name, x, y, rgba }) => {
    if (x >= raster.width || y >= raster.height) return [`${name}: outside ${String(raster.width)} x ${String(raster.height)}`]
    return raster.data[y * raster.width + x] === word(rgba) ? [] : [name]
  })
}

function sizeProblems(raster: Raster, width: number, height?: number) {
  return raster.width === width && (height === undefined || raster.height === height) ? [] : ["size"]
}

function altered(raster: Raster, changes: readonly Sample[]): Raster {
  const data = new Uint32Array(raster.data)
  for (const { x, y, rgba } of changes) data[y * raster.width + x] = word(rgba)
  return { ...raster, data }
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined
}

async function storedPictureSource(page: Page, id: string, note: string) {
  const response = await page.request.get(new URL(`/api/reviews/${id}`, page.url()).href)
  expect(response.ok()).toBe(true)
  const body: unknown = await response.json()
  const markers = field(body, "markers")
  if (!Array.isArray(markers)) throw new Error("Missing stored marks")
  const matches: unknown[] = markers.filter((marker: unknown) => field(marker, "note") === note)
  expect(matches).toHaveLength(1)
  expect(field(matches[0], "anchor")).toMatchObject({ text: rawScene.row })
  const source = field(field(matches[0], "picture"), "src")
  if (typeof source !== "string" || !source) throw new Error("Missing stored crop")
  return source
}

async function mediaBytes(page: Page, source: string) {
  const response = await page.request.get(new URL(source, page.url()).href)
  expect(response.ok()).toBe(true)
  return response.body()
}

async function box(locator: Locator) {
  const rect = await locator.boundingBox()
  if (!rect) throw new Error("Missing visible geometry")
  return rect
}

// The part of the frame that is on the screen, as the extension crops it; the drawing layer is hidden unless asked.
async function frameCrop(page: Page, iframe: Locator, withSelection: boolean) {
  const layer = iframe.contentFrame().locator("desk-marks-layer")
  const visible = await iframe.evaluate((element) => new Promise<{ x: number; y: number; width: number; height: number }>((resolve, reject) => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect()
      if (!entry?.isIntersecting) {
        reject(new Error("Missing visible frame geometry"))
        return
      }
      const { x, y, width, height } = entry.intersectionRect
      resolve({ x, y, width, height })
    })
    observer.observe(element)
  }))
  const x = Math.round(visible.x)
  const y = Math.round(visible.y)
  const rect = { x, y, width: Math.round(visible.x + visible.width) - x, height: Math.round(visible.y + visible.height) - y }
  if (!withSelection) await layer.evaluate((element) => { if (element instanceof HTMLElement) element.style.visibility = "hidden" })
  try {
    return pixels(await (await captureReference(page, rect))())
  } finally {
    if (!withSelection) await layer.evaluate((element) => { if (element instanceof HTMLElement) element.style.visibility = "" })
  }
}

test("constructed faults are rejected by the raw capture content checks", async () => {
  const reference = pixels(await readFile(published))
  expect(sizeProblems(reference, rawCapture.reference.width, rawCapture.reference.height)).toEqual([])
  expect(contentProblems(reference, rawCapture.samples)).toEqual([])
  const sample = (name: string) => {
    const found = rawCapture.samples.find((item) => item.name === name)
    if (!found) throw new Error(`Missing sample ${name}`)
    return found
  }
  const track: Rgba = [250, 250, 250, 255]
  const blue: Rgba = [21, 73, 183, 255]
  // A missing scrollbar: the thumb pixel shows the track.
  for (const name of ["list scrollbar thumb", "page scrollbar thumb"]) {
    const { x, y } = sample(name)
    expect(contentProblems(altered(reference, [{ name, x, y, rgba: track }]), rawCapture.samples), name).toEqual([name])
  }
  // A drawn selection frame: its color on the band edge.
  for (const name of ["row 20 edge top left", "row 20 edge bottom right"]) {
    const { x, y } = sample(name)
    expect(contentProblems(altered(reference, [{ name, x, y, rgba: blue }]), rawCapture.samples), name).toEqual([name])
  }
  // A missing row twenty band, a wrong picture and a wrong size.
  const { x, y } = sample("row 20 highlight")
  expect(contentProblems(altered(reference, [{ name: "band", x, y, rgba: track }]), rawCapture.samples)).toEqual(["row 20 highlight"])
  expect(contentProblems(altered(reference, rawCapture.samples.map((item) => ({ ...item, rgba: track }))), rawCapture.samples))
    .toHaveLength(rawCapture.samples.length - 2)
  expect(sizeProblems({ ...reference, width: 780 }, rawCapture.reference.width)).not.toEqual([])
  expect(contentProblems({ ...reference, width: 10, height: 10 }, rawCapture.samples)).toHaveLength(rawCapture.samples.length)
})

test(`${rawCapture.filename}: the raw capture of row twenty matches the prototype picture in content`, async ({ chromePage: page, desk }) => {
  const publishedBytes = await readFile(published)
  const reference = pixels(publishedBytes)
  expect(sizeProblems(reference, rawCapture.reference.width, rawCapture.reference.height)).toEqual([])
  expect(contentProblems(reference, rawCapture.samples)).toEqual([])

  await page.goto(`${desk.origin}/?review=${desk.ids.scroll}`)
  await page.getByRole("button", { name: rawScene.width, exact: true }).click()
  const iframe = iframeOf(page)
  await expect(iframe).toHaveCSS("width", "390px")
  const frame = iframe.contentFrame()
  await expect.poll(() => frame.locator("html").evaluate(() => [innerWidth, devicePixelRatio])).toEqual([390, 1])
  const list = frame.locator(".product-list")
  await list.evaluate((element, top) => { element.scrollTop = top }, rawScene.listScrollTop)
  const row = list.getByText(rawScene.row, { exact: true })
  expect(await list.evaluate((element) => {
    const view = element.getBoundingClientRect()
    return [...element.children].filter((item) => {
      const rect = item.getBoundingClientRect()
      return rect.top >= view.top && rect.bottom <= view.bottom
    }).map((item) => item.textContent)
  })).toEqual(rawScene.visibleRows)

  const iframeBox = await box(iframe)
  const rowBox = await box(row)
  const listBox = await box(list)
  const [pageScrollbarX, pageScrollbarY] = await frame.locator("html").evaluate((root) => [
    Math.floor((root.clientWidth + innerWidth) / 2), Math.floor(root.clientHeight / 4),
  ])
  const rowY = Math.round(rowBox.y - iframeBox.y + rowBox.height / 5)
  const samples: readonly Sample[] = [
    { name: "row 20", x: Math.round(rowBox.x - iframeBox.x + rowBox.width / 2), y: rowY, rgba: productColors.row },
    { name: "row 20 left edge", x: Math.round(rowBox.x - iframeBox.x + 1), y: rowY, rgba: productColors.row },
    {
      name: "list scrollbar",
      x: Math.floor((rowBox.x + rowBox.width + listBox.x + listBox.width) / 2 - iframeBox.x),
      y: Math.round(listBox.y - iframeBox.y + listBox.height * 0.8), rgba: productColors.listScrollbar,
    },
    { name: "page scrollbar", x: pageScrollbarX, y: pageScrollbarY, rgba: productColors.pageScrollbar },
  ]

  // The screen as it is before the selection, without the drawing layer: what the saved picture has to equal.
  const plain = await frameCrop(page, iframe, false)
  expect(contentProblems(plain, samples)).toEqual([])
  // Faults of the page itself: each has to change the pixels, and the content checks have to see the scrollbars go.
  const faults: Record<string, { apply: () => Promise<void>; restore: () => Promise<void>; sampled: string }> = {
    "a missing row twenty": {
      apply: () => row.evaluate((element) => { element.style.visibility = "hidden" }),
      restore: () => row.evaluate((element) => { element.style.visibility = "" }),
      sampled: "row 20",
    },
    "a missing list scrollbar": {
      apply: () => list.evaluate((element) => { element.style.overflowY = "hidden" }),
      restore: () => list.evaluate((element) => { element.style.overflowY = "" }),
      sampled: "list scrollbar",
    },
    "a missing page scrollbar": {
      apply: () => frame.locator("html").evaluate((root) => { root.style.overflowY = "hidden" }),
      restore: () => frame.locator("html").evaluate((root) => { root.style.overflowY = "" }),
      sampled: "page scrollbar",
    },
  }
  const faulty: Record<string, number> = {}
  for (const [fault, { apply, restore, sampled }] of Object.entries(faults)) {
    await apply()
    const broken = await frameCrop(page, iframe, false)
    faulty[fault] = differences(plain, broken, [])
    expect(faulty[fault], fault).toBeGreaterThan(0)
    expect(contentProblems(broken, samples.filter(({ name }) => name === sampled)), fault).toEqual([sampled])
    await restore()
    expect(differences(plain, await frameCrop(page, iframe, false), []), `${fault} restored`).toBe(0)
  }

  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await expect.poll(() => frame.locator("html").evaluate((root) =>
    root instanceof HTMLElement && root.style.touchAction === "none")).toBe(true)
  await row.click()
  const before = await previewBytes(preview(page))
  const raw = pixels(before)
  expect(contentProblems(raw, samples)).toEqual([])
  // The picture the extension takes is the screen as it was, without the drawing layer's frame.
  const different = differences(plain, raw, [])
  expect(different, "different pixels between the preview and the screen before the selection").toBe(0)
  // The fault of a drawn selection frame: the live frame with the drawing layer visible is not the preview.
  await iframe.scrollIntoViewIfNeeded()
  const framed = await frameCrop(page, iframe, true)
  expect(contentProblems(framed, samples)).toContain("row 20 left edge")
  faulty["a drawn selection frame"] = differences(raw, framed, [])
  expect(faulty["a drawn selection frame"], "a drawn selection frame").toBeGreaterThan(0)

  await page.getByRole("textbox", { name: "Mit látsz itt?" }).fill(rawScene.note)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  const saved = page.getByRole("listitem").filter({ hasText: rawScene.note })
  await expect(saved.getByRole("button", { name: /jelölés képe/ })).toBeVisible()
  const persisted = await mediaBytes(page, await storedPictureSource(page, desk.ids.scroll, rawScene.note))
  expect(persisted.equals(before), "persisted bytes equal the preview").toBe(true)

  await page.reload()
  await expect(saved).toBeVisible()
  await saved.getByRole("button", { name: /jelölés képe/ }).click()
  const reopenedSource = await page.getByRole("dialog").getByRole("img", { name: "A megjelölt HTML-oldal" }).getAttribute("src")
  if (!reopenedSource) throw new Error("Missing reopened crop")
  const reopened = await mediaBytes(page, reopenedSource)
  expect(reopened.equals(before), "reopened bytes equal the preview").toBe(true)

  await mkdir(join(evidence, "reference"), { recursive: true })
  await mkdir(join(evidence, "result"), { recursive: true })
  await writeFile(join(evidence, "reference", rawCapture.filename), publishedBytes)
  await writeFile(join(evidence, "result", rawCapture.filename), before)
  console.log(`${rawCapture.filename}: ${JSON.stringify({
    reference: [reference.width, reference.height], result: [raw.width, raw.height], bytes: before.length,
    sha256: hash(before), persistedEqual: true, reopenedEqual: true, rawDifferences: different, faults: faulty,
  })}`)
})
