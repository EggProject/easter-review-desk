import { client } from "./client.ts"
import { login } from "../../../../scripts/browser/accounts.mts"
import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config } from "@easter-review-desk/browser-harness/config"
import { suite } from "./config.ts"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { ReviewSendResult } from "@easter-review-desk/mcp-contract/review-send"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { expect, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Predicate, Schema } from "effect"
import { body, type Frame } from "@easter-review-desk/test-fixtures/server/mcp/integration/wire"
import tasks from "../../../contract/test/mcp/tasks.json" with { type: "json" }
import { clickMenuLabel, saveDecisionThroughPanel, waitForDecisionRows } from "../app-routes/reads.ts"
import { drawRectangle, saveNote } from "../server-mark-reload/gestures.ts"
import { pair, golden } from "@easter-review-desk/test-fixtures/test-fixtures"
import { expected, pictures } from "@easter-review-desk/test-fixtures/browser/assembled-mcp/pictures"

const evidence = new URL(`../../../../docs/evidence/${suite.evidenceDirectory}`, import.meta.url)
const { at, title, marker, decision, option } = golden
const tool = (name: string, args: object) => ({ name, arguments: args })

function exact({ raw, id }: Frame, result: object) {
  expect(raw).toStrictEqual({ jsonrpc: "2.0", id, result: { ...tasks.cancelAck.result, ...result } })
}

async function review(address: string, folder: string, page: Page) {
  const withMcp = client(folder, address)
  let taskId = ""
  let reviewId = ""
  const task = () => ({ ...tasks.cancelledWorking, createdAt: at, lastUpdatedAt: at, statusMessage: title, taskId })
  await page.goto(address)
  await expect(page.locator("section[aria-label=\"Várakozók\"]")).toBeVisible()
  await withMcp("worker-27", async (rpc) => {
    const sent = await rpc("tools/call", tool("review_send", { ...pair, upload: await pictures(folder) }))
    const { id, url } = Schema.decodeUnknownSync(ReviewSendResult)(body(sent)).structuredContent
    reviewId = id
    expect(url).toBe(address + "/?review=" + id)
    exact(sent, { content: [], structuredContent: {
      id, url, round: 1, delivery: "neither", warnings: ["Permission was not requested."], previousDecisions: [],
    } })
    await page.goto(url)
    await expect(page.getByTestId("image-shot")).toHaveCount(2)
    expect(new URL(page.url()).searchParams.get("review")).toBe(reviewId)
    const followed = await rpc("tools/call", tool("review_follow", { review_id: reviewId }))
    const working = body(followed)
    if (!Predicate.hasProperty(working, "taskId") || typeof working.taskId !== "string" || !working.taskId) throw new Error(JSON.stringify(working))
    taskId = working.taskId
    exact(followed, task())
    console.log(JSON.stringify({ "review-assembled": reviewId, taskId, chrome: page.context().browser()?.version() }))
    await page.getByRole("button", { name: "Jelölés rajzolása", exact: true }).click()
    await drawRectangle(page, page.locator('[data-testid="image-shot"][data-side="b"]'), marker)
    await saveNote(page, page.getByRole("textbox", { name: "Mit látsz itt?" }), marker.note)
    const saved = await saveDecisionThroughPanel(page, { option, note: decision.note, button: "Elfogadom változtatással" })
    expect(saved).toMatchObject({ reviewId, id: decision.decisionId, outcome: decision.outcome, optionLabel: option, note: decision.note })
    await clickMenuLabel(page, "Döntések")
    expect(await waitForDecisionRows(page, [saved.id])).toMatchObject([{
      id: saved.id, reviewTitle: title, option, note: decision.note, outcome: "Elfogadva változtatással",
    }])
    await page.getByRole("button", { name: `${saved.id} részletei`, exact: true }).click()
    const panel = page.getByRole("dialog", { name: "Döntés részletei" })
    for (const text of [decision.decisionId, title, option, decision.note]) {
      const field = panel.getByText(text, { exact: true })
      await expect(field).toBeVisible()
      await expect(field).toBeInViewport({ ratio: 1 })
      expect(await field.evaluate((node) => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight)).toBe(true)
    }
    await panel.getByRole("img").evaluate((image: HTMLImageElement) => image.decode())
    expect(await rendered(page, () => page.evaluate(() => [innerWidth, innerHeight]), matches([config.browser.viewport.width, config.browser.viewport.height]))).toEqual([config.browser.viewport.width, config.browser.viewport.height])
    await page.evaluate(async () => { await document.fonts.ready })
    await mkdir(evidence, { recursive: true })
    await page.screenshot({ path: fileURLToPath(new URL("assembled-mcp-decision.png", evidence)), animations: config.rendering.animations })
    const get = await rpc("tools/call", tool("review_get", { review_id: reviewId }))
    exact(get, await expected(address, body(get), decision, true))
  })
  await withMcp("reader", async (rpc) => {
    const frame = await rpc("tasks/get", { taskId })
    const completed = body(frame)
    if (!Predicate.hasProperty(completed, "result")) throw new Error(JSON.stringify(completed))
    exact(frame, { ...task(), status: "completed", resultType: "complete", result: await expected(address, completed.result) })
    const get = await rpc("tools/call", tool("review_get", { review_id: reviewId }))
    exact(get, await expected(address, body(get), decision, true))
  })
}

test("review-assembled preserves the Chrome decision and crop across product HTTP clients", async ({ page }) => {
  const folder = await mkdtemp(join(tmpdir(), "assembled-"))
  try {
    const server = await startService("apps/server/test/runtime/test-entry.ts", [
      "apps/server/dist/runtime/clock-entry.js", folder, "--host", config.fixtures.host, "--port", String(config.fixtures.port), String(Date.parse(at)),
    ])
    try {
      const { url } = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.URLFromString }))(server.line)
      const release = await login(folder, url.origin)
      try {
        await authenticate(page.context(), url.origin)
        await review(url.origin, folder, page)
      } finally {
        release()
      }
    } finally {
      await server.stop()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
