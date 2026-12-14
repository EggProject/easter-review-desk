import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const evidenceScreenshot = fileURLToPath(new URL("../../../../docs/evidence/issue-29/lifecycle-state.png", import.meta.url))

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

function readArray(value: unknown, name: string): ReadonlyArray<unknown> {
  const field = readField(value, name)
  if (!Array.isArray(field)) throw new Error(`field is not an array: ${name}`)
  return field
}

interface StoredEntry {
  readonly id: string
  readonly note: string
}

function readEntries(value: unknown, name: string): ReadonlyArray<StoredEntry> {
  return readArray(value, name).map((entry) => ({ id: readString(entry, "id"), note: readString(entry, "note") }))
}

async function stepResult(page: Page, id: string): Promise<unknown> {
  const raw = await page.locator(`#${id}`).getAttribute("data-result")
  if (raw === null) throw new Error(`no result exposed by the page: ${id}`)
  const parsed: unknown = JSON.parse(raw)
  return parsed
}

test("decides, comments and withdraws through the real lifecycle handlers on a disk store", async ({ page }) => {
  const service = await startService("apps/server/test/reviews/lifecycle/serve.ts")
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

    const change = await stepResult(page, "step-change")
    expect(readNumber(change, "request")).toBe(200)
    const decisionId = readString(change, "decisionId")
    expect(decisionId).toMatch(/^D-\d{4}$/)
    expect(readString(change, "status")).toBe("waiting-agent")
    expect(readEntries(change, "storedDecisions")).toContainEqual({ id: decisionId, note: "Javítsd a gombot." })
    await expect(page.locator("#change-status")).toHaveText("waiting-agent")
    await expect(page.locator("#change-note")).toHaveText("Javítsd a gombot.")

    const comment = await stepResult(page, "step-comment")
    expect(readNumber(comment, "request")).toBe(200)
    expect(readString(comment, "text")).toBe("Miért került lejjebb?")
    expect(readString(comment, "status")).toBe("waiting-user")
    expect(readArray(comment, "decisions")).toHaveLength(0)
    expect(readArray(comment, "comments").map((entry) => ({
      author: readString(entry, "author"),
      text: readString(entry, "text"),
    }))).toContainEqual({ author: "user", text: "Miért került lejjebb?" })

    const withdraw = await stepResult(page, "step-withdraw")
    expect(readNumber(withdraw, "request")).toBe(200)
    expect(readString(withdraw, "status")).toBe("superseded")
    const reason = readString(withdraw, "reason")
    expect(readString(withdraw, "withdrawalReason")).toBe(reason)
    expect(readArray(withdraw, "waitingBefore")).toContain("review-withdraw")
    expect(readArray(withdraw, "waitingAfter")).not.toContain("review-withdraw")
    expect(readEntries(withdraw, "decisionsAfter")).toEqual(readEntries(withdraw, "decisionsBefore"))

    await page.screenshot({ path: evidenceScreenshot })
  } finally {
    await service.stop()
  }
})
