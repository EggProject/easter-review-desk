import { suite as screenSettings } from "../submissions/config.ts"
import { viewport, evidenceUrl } from "./config.ts"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { mcpParseOptions, tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import { expect, type Page } from "@playwright/test"
import { test } from "../../src/browser/pinned-theme.ts"
import { Schema } from "effect"
import { toolBody, withWire } from "../../../../apps/server/test/mcp/tools/submissions/wire.ts"
import { startService } from "../../src/browser/service.ts"
import { buildScreen, openScreen } from "../submissions/fixture.ts"

test.use({ viewport, colorScheme: screenSettings.colorScheme })

const evidence = fileURLToPath(evidenceUrl)
const entry = fileURLToPath(new URL("../../../../apps/server/test/mcp/tools/submissions/serve.ts", import.meta.url))
const decodeService = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))
const decodeList = Schema.decodeUnknownSync(tools.submissions_list.result, mcpParseOptions)
const filters = { session_id: "worker-27", issue: "SHOP-101" }
const note = "A kosár ikon."

async function withService(folder: string, mode: "seed" | "restart", use: (url: string) => Promise<void>) {
  const service = await startService(entry, [folder, mode])
  try {
    await use(decodeService(service.line).url)
  } finally {
    await service.stop()
  }
}

function screen(page: Page) {
  const unassigned = page.getByRole("region", { name: "Nem hozzárendelt", exact: true })
  const assigned = page.getByRole("region", { name: "Hozzárendelt", exact: true })
  const card = page.locator('[data-slot="card"]').filter({ has: page.getByText("Kosár", { exact: true }) })
  const menu = page.getByRole("button", { name: "Beküldések", exact: true })
  return { unassigned, assigned, card, counter: menu.locator("..").locator('[data-slot="sidebar-menu-badge"]') }
}

async function showAssignment(page: Page, filename: string) {
  const { assigned, unassigned, card, counter } = screen(page)
  await expect(unassigned.locator('[data-slot="card"]')).toHaveCount(2)
  await expect(unassigned.locator(card)).toHaveCount(0)
  const moved = assigned.locator(card)
  await expect(moved.locator('[data-slot="badge"]')).toHaveText(["worker-27", "SHOP-101"])
  await expect(moved.getByRole("button", { name: /^Hozzárendelés/ })).toHaveCount(0)
  await expect(moved.locator("figcaption")).toHaveText(note)
  await expect(moved.getByRole("img")).toHaveJSProperty("naturalWidth", 342)
  await moved.scrollIntoViewIfNeeded()
  await expect(moved).toBeInViewport()
  await expect(counter).toHaveText("2")
  await expect(counter).toBeInViewport()
  await page.screenshot({ path: join(evidence, filename), animations: screenSettings.animations })
}

test("moves sub-a through HTTP in Chrome and preserves its assigned card, note and signed picture after restart", async ({ page }) => {
  const folder = await mkdtemp(join(tmpdir(), "submission-tools-"))
  try {
    const dist = await buildScreen(folder)
    await mkdir(evidence, { recursive: true })
    const original = { bytes: Buffer.alloc(0), sentAt: "" }
    await withService(folder, "seed", async (address) => {
      await withWire(address, folder, async (call) => {
        const { structuredContent: { submissions } } = decodeList(await toolBody(call, "submissions_list", {}))
        expect(submissions.map(({ id }) => id)).toEqual(["sub-a", "sub-b", "sub-c"])
        const [cart] = submissions
        const mark = cart?.marks[0]
        if (!cart || !mark) throw new Error("Missing the cart submission picture")
        expect(cart.pageTitle).toBe("Kosár")
        expect(mark.note).toBe(note)
        original.bytes = Buffer.from(await (await fetch(mark.picture.src)).arrayBuffer())
        original.sentAt = cart.sentAt
        expect(original.bytes.length).toBeGreaterThan(0)
      })
      await openScreen(page, address, dist, original.sentAt)
      const { unassigned, assigned, card, counter } = screen(page)
      await expect(unassigned.getByRole("heading", { name: /^Nem hozzárendelt/ })).toBeVisible()
      await expect(assigned.getByRole("heading", { name: /^Hozzárendelt/ })).toBeVisible()
      await expect(unassigned.locator('[data-slot="card"]')).toHaveCount(3)
      await expect(assigned.locator(card)).toHaveCount(0)
      await expect(unassigned.locator(card).getByRole("button", { name: "Hozzárendelés: Kosár" })).toBeEnabled()
      await expect(counter).toHaveText("3")
      await withWire(address, folder, async (call) => {
        expect(await toolBody(call, "submission_assign", { submission_id: "sub-a", ...filters }))
          .toEqual({ content: [{ type: "text", text: "Hozzárendelve." }] })
        const { structuredContent: { submissions } } = decodeList(await toolBody(call, "submissions_list", {}))
        expect(submissions.map(({ id }) => id)).toEqual(["sub-a", "sub-b", "sub-c"])
        expect(submissions[0]).toMatchObject({ sessionId: filters.session_id, issueKey: filters.issue })
      })
      await showAssignment(page, "agent-assignment.png")
      await page.goto("about:blank")
    })
    await withService(folder, "restart", async (address) => {
      await withWire(address, folder, async (call) => {
        const { structuredContent: { submissions } } = decodeList(await toolBody(call, "submissions_list", filters))
        expect(submissions.map(({ id }) => id)).toEqual(["sub-a"])
        expect(submissions[0]).toMatchObject({ sessionId: filters.session_id, issueKey: filters.issue })
        const mark = submissions[0]?.marks[0]
        if (!mark) throw new Error("Missing the persisted cart picture")
        expect(mark.note).toBe(note)
        expect(Buffer.from(await (await fetch(mark.picture.src)).arrayBuffer())).toEqual(original.bytes)
      })
      await openScreen(page, address, dist, original.sentAt)
      await showAssignment(page, "assigned-counter.png")
    })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
