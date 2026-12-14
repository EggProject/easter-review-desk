import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const evidenceScreenshot = fileURLToPath(new URL("../../../../docs/evidence/issue-28/intake-rounds.png", import.meta.url))

const question = "A gomb a kártyán belül marad 1280 képponton?"
const note = "Tedd beljebb a gombot 1280-on."
const summary = "a gomb 1280-on a kártyán belül van"
const warning = "320-nak jelölve, 400 képpontnak mérve"

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  return typeof entries.find(([key]) => key === "url")?.[1] === "string"
}

function readField(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null) throw new Error(`not an object while reading ${name}`)
  const entry = Object.entries(value).find(([key]) => key === name)
  if (entry === undefined) throw new Error(`missing field: ${name}`)
  return entry[1]
}

function readOptionalString(value: unknown, name: string): string | undefined {
  if (typeof value !== "object" || value === null) throw new Error(`not an object while reading ${name}`)
  if (Object.entries(value).find(([key]) => key === name) === undefined) return undefined
  return readString(value, name)
}

function readString(value: unknown, name: string): string {
  const field = readField(value, name)
  if (typeof field !== "string") throw new Error(`field is not a string: ${name}`)
  return field
}

function readNumber(value: unknown, name: string): number {
  const field = readField(value, name)
  if (typeof field !== "number") throw new Error(`field is not a number: ${name}`)
  return field
}

function readBoolean(value: unknown, name: string): boolean {
  const field = readField(value, name)
  if (typeof field !== "boolean") throw new Error(`field is not a boolean: ${name}`)
  return field
}

function readArray(value: unknown, name: string): ReadonlyArray<unknown> {
  const field = readField(value, name)
  if (!Array.isArray(field)) throw new Error(`field is not an array: ${name}`)
  return field
}

interface StoredImage {
  readonly side: string
  readonly label: string
  readonly path: string
  readonly width: number
  readonly commit: string
}

interface StoredMedia {
  readonly path: string
  readonly hash: string
}

interface StoredRound {
  readonly n: number
  readonly question: string
  readonly decisionId: string | undefined
  readonly note: string | undefined
  readonly outcome: string | undefined
  readonly images: ReadonlyArray<StoredImage>
  readonly media: ReadonlyArray<StoredMedia>
}

function readImages(value: unknown): ReadonlyArray<StoredImage> {
  return readArray(value, "images").map((image) => ({
    side: readString(image, "side"),
    label: readString(image, "label"),
    path: readString(image, "path"),
    width: readNumber(image, "width"),
    commit: readString(image, "commit"),
  }))
}

function readMedia(value: unknown): ReadonlyArray<StoredMedia> {
  return readArray(value, "media").map((file) => ({
    path: readString(file, "path"),
    hash: readString(file, "hash"),
  }))
}

function readRound(value: unknown): StoredRound {
  return {
    n: readNumber(value, "n"),
    question: readString(value, "question"),
    decisionId: readOptionalString(value, "decisionId"),
    note: readOptionalString(value, "note"),
    outcome: readOptionalString(value, "outcome"),
    images: readImages(value),
    media: readMedia(value),
  }
}

async function stepResult(page: Page, id: string): Promise<unknown> {
  const raw = await page.locator(`#${id}`).getAttribute("data-result")
  if (raw === null) throw new Error(`no result exposed by the page: ${id}`)
  const parsed: unknown = JSON.parse(raw)
  return parsed
}

test("submits a picture pair, decides round one and corrects it through the real intake handlers on a disk store", async ({ page }) => {
  const service = await startService("apps/server/test/reviews/intake/serve.ts")
  try {
    if (!isServeLine(service.line)) throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    const { url } = service.line
    await page.route(`${url}/probe/**`, (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
      return route.fulfill({ path: join(suiteFolder, name) })
    })
    await page.goto(`${url}/probe/index.html`)
    await page.waitForFunction(() => {
      const run = document.body.dataset.run
      return run === "done" || (run !== undefined && run.startsWith("error"))
    })
    const run = await page.evaluate(() => document.body.dataset.run)
    if (run !== "done") throw new Error(`the measuring page stopped: ${run ?? "no run value"}`)

    const upload = await stepResult(page, "step-upload")
    expect(readNumber(upload, "request")).toBe(200)
    const reviewId = readString(upload, "reviewId")
    expect(reviewId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(readNumber(upload, "round")).toBe(1)
    expect(readArray(upload, "warnings")).toStrictEqual([warning])
    expect(readString(upload, "question")).toBe(question)
    await expect(page.locator("#upload-id")).toHaveText(reviewId)
    await expect(page.locator("#upload-question")).toHaveText(question)
    await expect(page.locator("#upload-warning")).toHaveText(warning)

    const decision = await stepResult(page, "step-decision")
    expect(readNumber(decision, "request")).toBe(200)
    const decisionId = readString(decision, "decisionId")
    expect(decisionId).toMatch(/^D-\d{4}$/)
    expect(readString(decision, "status")).toBe("waiting-agent")
    expect(readString(decision, "note")).toBe(note)
    const roundOneBefore = readRound(readField(decision, "roundOne"))
    expect(roundOneBefore.n).toBe(1)
    expect(roundOneBefore.question).toBe(question)
    expect(roundOneBefore.decisionId).toBe(decisionId)
    expect(roundOneBefore.note).toBe(note)
    expect(roundOneBefore.outcome).toBe("accepted-with-changes")
    expect(roundOneBefore.images).toStrictEqual([
      { side: "a", label: "Előtte", path: "elotte.png", width: 320, commit: "a1b2c3d" },
      { side: "b", label: "Utána", path: "utana.png", width: 1280, commit: "e4f5a6b" },
    ])
    expect(roundOneBefore.media.map(({ path }) => path)).toStrictEqual(["elotte.png", "utana.png"])
    for (const { hash } of roundOneBefore.media) expect(hash).toMatch(/^[0-9a-f]{64}$/)
    await expect(page.locator("#decision-id")).toHaveText(decisionId)
    await expect(page.locator("#decision-status")).toHaveText("waiting-agent")
    await expect(page.locator("#decision-note")).toHaveText(note)

    const correction = await stepResult(page, "step-correction")
    expect(readNumber(correction, "request")).toBe(200)
    expect(readString(correction, "reviewId")).toBe(reviewId)
    expect(readNumber(correction, "round")).toBe(2)
    expect(readString(correction, "summary")).toBe(summary)
    expect(readString(correction, "id")).toBe(reviewId)
    expect(readString(correction, "status")).toBe("waiting-user")
    expect(readArray(correction, "rounds")).toStrictEqual([
      { n: 1, summary: "" },
      { n: 2, summary },
    ])
    const before = readRound(readField(correction, "before"))
    const after = readRound(readField(correction, "after"))
    expect(after).toStrictEqual(before)
    expect(after.decisionId).toBe(decisionId)
    expect(after.note).toBe(note)
    expect(after.images).toStrictEqual(roundOneBefore.images)
    expect(after.media).toStrictEqual(roundOneBefore.media)
    const second = readRound(readField(correction, "second"))
    expect(second.n).toBe(2)
    expect(second.images).toStrictEqual(roundOneBefore.images)
    for (const file of second.media) {
      expect(after.media.find((older) => older.path === file.path)?.hash).not.toBe(file.hash)
    }

    const state = await stepResult(page, "step-state")
    expect(readBoolean(state, "retained")).toBe(true)
    expect(readBoolean(state, "fresh")).toBe(true)

    await expect(page.locator("#correction-round")).toHaveText("2")
    await expect(page.locator("#correction-summary")).toHaveText(summary)
    await expect(page.locator("#state-id")).toHaveText(reviewId)
    await expect(page.locator("#state-rounds")).toHaveText("2")
    await expect(page.locator("#state-status")).toHaveText("waiting-user")
    await expect(page.locator("#state-round-one-decision")).toHaveText(decisionId)
    await expect(page.locator("#state-round-one-note")).toHaveText(note)
    await expect(page.locator("#state-media-retained")).toHaveText("igen")
    await expect(page.locator("#state-media-fresh")).toHaveText("igen")

    await page.screenshot({ path: evidenceScreenshot })
  } finally {
    await service.stop()
  }
})
