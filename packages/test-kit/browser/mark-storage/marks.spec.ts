import { rendered } from "../../src/browser/rendered.ts"
import { assetUrl } from "../../../../scripts/browser/assets.ts"
import { mediaPrefix } from "@easter-review-desk-mcp/contract/http/media/group"
import { resolveEvidence, settings } from "./config.ts"
import { createHash } from "node:crypto"
import { expect, test } from "@playwright/test"
import type { Locator, Page } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const evidenceScreenshot = resolveEvidence(settings.evidence)

interface ServeLine {
  readonly url: string
}

interface StoredMark {
  readonly raw: unknown
  readonly id: string
  readonly n: number
  readonly author: string
  readonly note: string
  readonly color?: string
  readonly shape?: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly anchor?: { readonly selector: string; readonly text: string }
  readonly picture?: { readonly src: string }
}

interface StoredMediaFile {
  readonly path: string
  readonly name: string
  readonly hash: string
}

interface StoredState {
  readonly kind: string
  readonly markers: ReadonlyArray<StoredMark>
  readonly media: { readonly files: ReadonlyArray<StoredMediaFile> }
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  return typeof Object.entries(value).find(([key]) => key === "url")?.[1] === "string"
}

function readField(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null) throw new Error(`not an object while reading ${name}`)
  const entry = Object.entries(value).find(([key]) => key === name)
  if (entry === undefined) throw new Error(`missing field: ${name}`)
  return entry[1]
}

function readOptionalField(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null) throw new Error(`not an object while reading ${name}`)
  return Object.entries(value).find(([key]) => key === name)?.[1]
}

function readString(value: unknown, name: string): string {
  const field = readField(value, name)
  if (typeof field !== "string") throw new Error(`field is not a string: ${name}`)
  return field
}

function readOptionalString(value: unknown, name: string): string | undefined {
  const field = readOptionalField(value, name)
  if (field === undefined) return undefined
  if (typeof field !== "string") throw new Error(`field is not a string: ${name}`)
  return field
}

function readNumber(value: unknown, name: string): number {
  const field = readField(value, name)
  if (typeof field !== "number") throw new Error(`field is not a number: ${name}`)
  return field
}

function readArray(value: unknown, name: string): ReadonlyArray<unknown> {
  const field = readField(value, name)
  if (!Array.isArray(field)) throw new Error(`field is not an array: ${name}`)
  return field
}

function parseMark(raw: unknown): StoredMark {
  const rawAnchor = readOptionalField(raw, "anchor")
  const anchor = rawAnchor === undefined ? undefined : {
    selector: readString(rawAnchor, "selector"),
    text: readString(rawAnchor, "text"),
  }
  const rawPicture = readOptionalField(raw, "picture")
  const picture = rawPicture === undefined ? undefined : {
    src: readString(rawPicture, "src"),
  }
  return {
    raw,
    id: readString(raw, "id"),
    n: readNumber(raw, "n"),
    author: readString(raw, "author"),
    note: readString(raw, "note"),
    ...(readOptionalString(raw, "color") === undefined ? {} : { color: readOptionalString(raw, "color") }),
    ...(readOptionalString(raw, "shape") === undefined ? {} : { shape: readOptionalString(raw, "shape") }),
    x: readNumber(raw, "x"),
    y: readNumber(raw, "y"),
    w: readNumber(raw, "w"),
    h: readNumber(raw, "h"),
    ...(anchor === undefined ? {} : { anchor }),
    ...(picture === undefined ? {} : { picture }),
  }
}

async function readSampleState(page: Page, sampleKey: string): Promise<StoredState> {
  const raw = await page.locator(`#sample-${sampleKey}`).getAttribute("data-state")
  if (raw === null) throw new Error(`missing data-state on ${sampleKey}`)
  const parsed: unknown = JSON.parse(raw)
  const media = readField(parsed, "media")
  return {
    kind: readString(parsed, "kind"),
    markers: readArray(parsed, "markers").map(parseMark),
    media: {
      files: readArray(media, "files").map((file) => ({
        path: readString(file, "path"),
        name: readString(file, "name"),
        hash: readString(file, "hash"),
      })),
    },
  }
}

async function waitUntilReady(page: Page): Promise<void> {
  const run = await rendered(page, () => page.evaluate(() => document.body.dataset.run),
    value => value === "ready" || value?.startsWith("error") === true)
  if (run !== "ready") throw new Error(`the measuring page stopped: ${run ?? "no run value"}`)
}

async function waitUntilIdle(page: Page): Promise<void> {
  await expect(page.locator("body")).toHaveAttribute("data-busy", "idle")
}

async function fetchBytes(page: Page, path: string): Promise<ReadonlyArray<number>> {
  const response = await page.request.get(path)
  expect(response.status()).toBe(200)
  return Array.from(await response.body())
}

function sampleRow(page: Page, sampleKey: string, author: "agent" | "user"): Locator {
  return page.locator(`#sample-${sampleKey} .mark-row[data-author="${author}"]`)
}

test("saves, edits, reloads and deletes own marks through the real mark handlers on a disk store", async ({ page }) => {
  const service = await startService("apps/server/test/reviews/marks/serve.ts")
  try {
    if (!isServeLine(service.line)) throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    const { url } = service.line
    await page.route(`${url}/probe/**`, async (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
      return route.fulfill({ response: await route.fetch({ url: assetUrl("mark-storage", name) }) })
    })

    await page.goto(`${url}/probe/index.html`)
    await waitUntilReady(page)

    for (const sampleKey of ["picture", "text", "video", "batch", "html"] as const) {
      const agentRow = sampleRow(page, sampleKey, "agent")
      await expect(agentRow).toHaveCount(1)
      await expect(agentRow.locator("input, select, button")).toHaveCount(0)

      const ownRow = sampleRow(page, sampleKey, "user")
      await expect(ownRow).toHaveCount(1)
      await expect(ownRow.locator('input[data-field="note"]')).toBeVisible()
      await expect(ownRow.locator('button[data-action="save"]')).toBeVisible()
      await expect(ownRow.locator('button[data-action="delete"]')).toBeVisible()

      const hasColor = sampleKey !== "text"
      const hasShape = sampleKey === "picture" || sampleKey === "video" || sampleKey === "batch"
      await expect(ownRow.locator('select[data-field="color"]')).toHaveCount(hasColor ? 1 : 0)
      await expect(ownRow.locator('select[data-field="shape"]')).toHaveCount(hasShape ? 1 : 0)
    }

    const pictureBefore = await readSampleState(page, "picture")
    const agentMarkBefore = pictureBefore.markers.find((mark) => mark.author === "agent")
    if (agentMarkBefore === undefined) throw new Error("missing agent picture mark")
    const ownPictureBefore = pictureBefore.markers.find((mark) => mark.author === "user")
    if (ownPictureBefore?.picture === undefined) throw new Error("missing crop on own picture mark")
    const ownCropBytesBefore = await fetchBytes(page, `${url}${ownPictureBefore.picture.src}`)
    expect(ownCropBytesBefore.length).toBeGreaterThan(0)
    const agentCropBefore = pictureBefore.media.files.find((file) => file.path === "agent-crop.png")
    if (agentCropBefore === undefined) throw new Error("missing agent-crop.png in picture media")
    const agentCropUrl = `${url}${mediaPrefix}${encodeURIComponent(agentCropBefore.name)}`
    const agentCropBytesBefore = await fetchBytes(page, agentCropUrl)
    expect(createHash("sha256").update(Buffer.from(agentCropBytesBefore)).digest("hex")).toBe(agentCropBefore.hash)

    const ownPictureRow = sampleRow(page, "picture", "user")
    await ownPictureRow.locator('input[data-field="note"]').fill("Javított jegyzet.")
    await ownPictureRow.locator('button[data-action="save"]').click()
    await waitUntilIdle(page)

    await page.reload()
    await waitUntilReady(page)

    const pictureAfterReload = await readSampleState(page, "picture")
    const ownPictureAfterReload = pictureAfterReload.markers.find((mark) => mark.author === "user")
    expect(ownPictureAfterReload?.note).toBe("Javított jegyzet.")
    expect(ownPictureAfterReload?.x).toBe(0.1)
    expect(ownPictureAfterReload?.y).toBe(0.2)
    expect(ownPictureAfterReload?.w).toBe(0.3)
    expect(ownPictureAfterReload?.h).toBe(0.4)
    if (ownPictureAfterReload?.picture === undefined) throw new Error("missing crop after reload")
    expect(await fetchBytes(page, `${url}${ownPictureAfterReload.picture.src}`)).toStrictEqual(ownCropBytesBefore)
    await expect(sampleRow(page, "picture", "user").locator('input[data-field="note"]')).toHaveValue("Javított jegyzet.")

    const pictureFrame = page.locator('#sample-picture [data-mark-frame][data-author="user"]')
    await expect(pictureFrame).toHaveCount(1)
    await sampleRow(page, "picture", "user").locator('button[data-action="delete"]').click()
    await waitUntilIdle(page)
    await expect(pictureFrame).toHaveCount(0)
    await expect(sampleRow(page, "picture", "user")).toHaveCount(0)
    const deletedCropResponse = await page.request.get(`${url}${ownPictureAfterReload.picture.src}`)
    expect(deletedCropResponse.status()).toBe(404)

    const pictureAfterDelete = await readSampleState(page, "picture")
    expect(pictureAfterDelete.markers.map(({ raw }) => raw)).toStrictEqual([agentMarkBefore.raw])
    const agentCropAfter = pictureAfterDelete.media.files.find((file) => file.path === "agent-crop.png")
    expect(agentCropAfter).toStrictEqual(agentCropBefore)
    expect(await fetchBytes(page, agentCropUrl)).toStrictEqual(agentCropBytesBefore)

    const htmlBefore = await readSampleState(page, "html")
    const ownHtmlBefore = htmlBefore.markers.find((mark) => mark.author === "user")
    if (ownHtmlBefore?.picture === undefined) throw new Error("missing selection picture on own html mark")
    const htmlSelectionBytesBefore = await fetchBytes(page, `${url}${ownHtmlBefore.picture.src}`)

    const ownHtmlRow = sampleRow(page, "html", "user")
    await ownHtmlRow.locator('input[data-field="note"]').fill("Módosított HTML jegyzet.")
    await ownHtmlRow.locator('select[data-field="color"]').selectOption("purple")
    await ownHtmlRow.locator('button[data-action="save"]').click()
    await waitUntilIdle(page)

    const htmlAfterEdit = await readSampleState(page, "html")
    const ownHtmlAfterEdit = htmlAfterEdit.markers.find((mark) => mark.author === "user")
    expect(ownHtmlAfterEdit?.note).toBe("Módosított HTML jegyzet.")
    expect(ownHtmlAfterEdit?.color).toBe("purple")
    expect(ownHtmlAfterEdit?.anchor).toStrictEqual({ selector: "#row-apron", text: "Kosár" })
    expect(ownHtmlAfterEdit?.x).toBe(0.1)
    expect(ownHtmlAfterEdit?.y).toBe(0.2)
    expect(ownHtmlAfterEdit?.w).toBe(0.3)
    expect(ownHtmlAfterEdit?.h).toBe(0.4)
    if (ownHtmlAfterEdit?.picture === undefined) throw new Error("missing selection picture after html edit")
    const htmlSelectionBytesAfter = await fetchBytes(page, `${url}${ownHtmlAfterEdit.picture.src}`)
    expect(htmlSelectionBytesAfter).toStrictEqual(htmlSelectionBytesBefore)

    const textHighlight = page.locator('#sample-text [data-mark-highlight][data-author="user"]')
    await expect(textHighlight).toHaveCount(1)
    await sampleRow(page, "text", "user").locator('button[data-action="delete"]').click()
    await waitUntilIdle(page)
    await expect(textHighlight).toHaveCount(0)

    for (const sampleKey of ["video", "batch", "html"] as const) {
      const frame = page.locator(`#sample-${sampleKey} [data-mark-frame][data-author="user"]`)
      await expect(frame).toHaveCount(1)
      await sampleRow(page, sampleKey, "user").locator('button[data-action="delete"]').click()
      await waitUntilIdle(page)
      await expect(frame).toHaveCount(0)
    }

    await page.evaluate(() => {
      const button = document.getElementById("restore-edited")
      if (!(button instanceof HTMLButtonElement)) throw new Error("missing restore-edited button")
      button.click()
    })
    await waitUntilIdle(page)

    for (const sampleKey of ["picture", "text", "video", "batch", "html"] as const) {
      await expect(sampleRow(page, sampleKey, "agent")).toHaveCount(1)
      await expect(sampleRow(page, sampleKey, "user")).toHaveCount(1)
    }
    await expect(sampleRow(page, "picture", "user").locator('input[data-field="note"]')).toHaveValue("Javított jegyzet.")
    await expect(sampleRow(page, "html", "user").locator('input[data-field="note"]')).toHaveValue("Módosított HTML jegyzet.")

    await page.screenshot({ path: evidenceScreenshot })
  } finally {
    await service.stop()
  }
})
