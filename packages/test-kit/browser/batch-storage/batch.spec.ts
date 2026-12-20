import { rendered } from "../../src/browser/rendered.ts"
import { assetUrl } from "../../../../scripts/browser/assets.ts"
import { suite as scenario } from "./config.ts"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const evidenceScreenshot = fileURLToPath(new URL(`../../../../docs/evidence/${scenario.evidence}/stored-batch-result.png`, import.meta.url))

interface ServeLine {
  readonly url: string
}

interface StoredFrame {
  readonly id: string
  readonly verdict: string
  readonly note?: string
}

interface StoredDecision {
  readonly id: string
}

interface StoredState {
  readonly frames: ReadonlyArray<StoredFrame>
  readonly decisions: ReadonlyArray<StoredDecision>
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

function readArray(value: unknown, name: string): ReadonlyArray<unknown> {
  const field = readField(value, name)
  if (!Array.isArray(field)) throw new Error(`field is not an array: ${name}`)
  return field
}

function parseFrame(raw: unknown): StoredFrame {
  const note = readOptionalString(raw, "note")
  return {
    id: readString(raw, "id"),
    verdict: readOptionalString(raw, "verdict") ?? "unreviewed",
    ...(note === undefined ? {} : { note }),
  }
}

function parseDecision(raw: unknown): StoredDecision {
  return { id: readString(raw, "id") }
}

async function readStoredState(page: Page): Promise<StoredState> {
  const raw = await page.locator("#batch").getAttribute("data-state")
  if (raw === null) throw new Error("missing data-state on the batch")
  const parsed: unknown = JSON.parse(raw)
  return {
    frames: readArray(parsed, "frames").map(parseFrame),
    decisions: readArray(parsed, "decisions").map(parseDecision),
  }
}

async function waitUntilReady(page: Page): Promise<void> {
  const run = await rendered(page, () => page.evaluate(() => document.body.dataset.run),
    value => value === "ready" || value?.startsWith("error") === true)
  if (run !== "ready") throw new Error(`the measuring page stopped: ${run ?? "no run value"}`)
}

test("saves 26 verdicts through the real batch handlers, closes the batch and reads back every verdict, both notes and the one decision after a reload", async ({ page }) => {
  const service = await startService("apps/server/test/reviews/batch/serve.ts")
  try {
    if (!isServeLine(service.line)) throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    const { url } = service.line
    await page.route(`${url}/probe/**`, async (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
      return route.fulfill({ response: await route.fetch({ url: assetUrl("batch-storage", name) }) })
    })

    await page.goto(`${url}/probe/index.html`)
    await waitUntilReady(page)

    await page.reload()
    await waitUntilReady(page)

    const state = await readStoredState(page)
    expect(state.frames, "stored frame count").toHaveLength(26)

    const okIds = state.frames.filter(({ verdict }) => verdict === "ok").map(({ id }) => id)
    expect(okIds, "stored ok frame ids").toStrictEqual(
      Array.from({ length: 24 }, (_, index) => `frame-${String(index + 3).padStart(2, "0")}`),
    )

    const changed = state.frames.filter(({ verdict }) => verdict === "change")
    expect(changed.map(({ id }) => id), "stored changed frame ids").toStrictEqual(["frame-01", "frame-02"])
    const firstChange = changed.find(({ id }) => id === "frame-01")
    if (firstChange === undefined) throw new Error("missing stored change verdict for frame-01")
    expect(firstChange.note, "frame-01 original note").toBe("A Leírás mező túl széles.")
    const secondChange = changed.find(({ id }) => id === "frame-02")
    if (secondChange === undefined) throw new Error("missing stored change verdict for frame-02")
    expect(secondChange.note, "frame-02 original note").toBe("A Mentés gomb mobilon lelóg.")

    expect(state.decisions, "stored decision count").toHaveLength(1)
    const savedDecision = state.decisions.find(({ id }) => id === "D-0001")
    if (savedDecision === undefined) throw new Error("the stored decision id does not match the server finish test")

    await expect(page.locator(".frame-card[data-verdict='ok']")).toHaveCount(24)
    await expect(page.locator(".frame-card[data-verdict='change']")).toHaveCount(2)
    const firstCard = page.locator(".frame-card[data-frame='frame-01']")
    await expect(firstCard).toHaveAttribute("data-verdict", "change")
    await expect(firstCard.locator("[data-note]")).toHaveText("A Leírás mező túl széles.")
    const secondCard = page.locator(".frame-card[data-frame='frame-02']")
    await expect(secondCard).toHaveAttribute("data-verdict", "change")
    await expect(secondCard.locator("[data-note]")).toHaveText("A Mentés gomb mobilon lelóg.")
    await expect(page.locator("#decision [data-decision-id]")).toHaveAttribute("data-decision-id", "D-0001")
    await expect(page.locator("#decision [data-decision-id]")).toHaveText("D-0001")

    await page.screenshot({ path: evidenceScreenshot })
  } finally {
    await service.stop()
  }
})
