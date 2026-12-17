import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { startService } from "@easter-review-desk-mcp/test-kit/browser/service"
import { chromium, expect, test } from "@playwright/test"
import { Predicate, Schema } from "effect"
import { body, withMcp, type Frame } from "../../../../apps/mcp/test/integration/wire.ts"
import tasks from "../../../contract/test/mcp/tasks.json" with { type: "json" }
import pair from "../../fixtures/assembled-mcp/pair.json" with { type: "json" }
import golden from "../../goldens/assembled-mcp/decision.json" with { type: "json" }
import { clickMenuLabel, saveDecisionThroughPanel, waitForDecisionRows } from "../app-routes/reads.ts"
import { chromeWrapper, ownerPresent } from "../desk-open/profile.ts"
import { buildExtension, deskPage } from "../review-send/desk.ts"
import { drawRectangle, saveNote } from "../server-mark-reload/gestures.ts"
import { expected, pictures } from "./pictures.ts"

const evidence = new URL("../../../../docs/evidence/issue-78/assembled-mcp/", import.meta.url)
const { at, title, marker, decision, option } = golden
const tool = (name: string, args: object) => ({ name, arguments: args })

function exact({ raw, id }: Frame, result: object) {
  expect(raw).toStrictEqual({ jsonrpc: "2.0", id, result: { ...tasks.cancelAck.result, ...result } })
}

async function review(address: string, folder: string) {
  let taskId = ""
  let reviewId = ""
  const task = () => ({ ...tasks.cancelledWorking, createdAt: at, lastUpdatedAt: at, statusMessage: title, taskId })
  await withMcp(address, folder, "worker-27", async (rpc) => {
    const sent = await rpc("tools/call", tool("review_send", { ...pair, upload: await pictures(folder) }))
    const result = body(sent)
    if (!Predicate.hasProperty(result, "structuredContent") || !Predicate.hasProperty(result.structuredContent, "id") ||
      typeof result.structuredContent.id !== "string") throw new Error(JSON.stringify(result))
    reviewId = result.structuredContent.id
    exact(sent, { content: [], structuredContent: { id: reviewId, round: 1, delivery: "opened", warnings: [], previousDecisions: [] } })
    const profileRoot = join(folder, "home", ".cache", "review-desk")
    const profiles = (await readdir(profileRoot)).filter((name) => name.startsWith("desk-"))
    expect(profiles).toHaveLength(1)
    const profile = join(profileRoot, profiles[0] ?? "")
    const [port] = (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")
    if (!port || !/^\d+$/.test(port)) throw new Error("Missing Chrome port")
    const browser = await chromium.connectOverCDP("http://127.0.0.1:" + port)
    try {
      const page = await deskPage(browser)
      await expect(page.getByTestId("image-shot")).toHaveCount(2)
      expect(new URL(page.url()).searchParams.get("review")).toBe(reviewId)
      const followed = await rpc("tools/call", tool("review_follow", { review_id: reviewId }))
      const working = body(followed)
      if (!Predicate.hasProperty(working, "taskId") || typeof working.taskId !== "string" || !working.taskId) throw new Error(JSON.stringify(working))
      taskId = working.taskId
      exact(followed, task())
      console.log(JSON.stringify({ "review-assembled": reviewId, taskId, chrome: browser.version() }))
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
      await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([1440, 900])
      await page.evaluate(async () => { await document.fonts.ready })
      await mkdir(evidence, { recursive: true })
      await page.screenshot({ path: fileURLToPath(new URL("assembled-mcp-decision.png", evidence)), animations: "disabled" })
      const get = await rpc("tools/call", tool("review_get", { review_id: reviewId }))
      exact(get, await expected(folder, body(get)))
    } finally {
      await (await browser.newBrowserCDPSession()).send("Browser.close")
      await browser.close()
      await expect.poll(() => ownerPresent(profile)).toBe(false)
    }
  }, await chromeWrapper(folder))
  await withMcp(address, folder, "reader", async (rpc) => {
    const frame = await rpc("tasks/get", { taskId })
    const completed = body(frame)
    if (!Predicate.hasProperty(completed, "result")) throw new Error(JSON.stringify(completed))
    exact(frame, { ...task(), status: "completed", resultType: "complete", result: await expected(folder, completed.result) })
    const get = await rpc("tools/call", tool("review_get", { review_id: reviewId }))
    exact(get, await expected(folder, body(get)))
  })
}

test.beforeAll(buildExtension)
test("review-assembled preserves the Chrome decision and crop across product stdio clients", async () => {
  const folder = await mkdtemp(join(tmpdir(), "assembled-"))
  try {
    const server = await startService("apps/server/test/runtime/clock-entry.ts", [
      "--host", "127.0.0.1", "--port", "0", "--data-dir", folder, String(Date.parse(at)),
    ])
    try {
      const { url } = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.URLFromString }))(server.line)
      await review(url.origin, folder)
    } finally {
      await server.stop()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
