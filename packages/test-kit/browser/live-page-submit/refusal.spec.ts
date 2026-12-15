import { spawnSync } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { SubmissionInputRefused } from "@easter-review-desk-mcp/contract/http/submissions/responses"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { launchChromeWithExtension, type ChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { startCountedServer, type CountedServer } from "./counted-server.ts"
import { composeEvidence, pairShots } from "./evidence.ts"
import { readGolden } from "./golden.ts"
import { configureDesk, markElement, prepareMarkingWindow, startFixturePage, typeNote } from "./harness.ts"
import { readServiceInventory, type ServiceInventory } from "./inventory.ts"
import { openPanel, type OpenedPanel } from "./panel.ts"
import { seedAssignedSubmission } from "./seed.ts"
import { startDeskService, type DeskService } from "./service.ts"

declare const chrome: {
  tabs: {
    captureVisibleTab(...args: unknown[]): Promise<string>
  }
}

const decodeRefusal = Schema.decodeUnknownSync(Schema.fromJsonString(SubmissionInputRefused))
const refusalReason = "Hiányzó jelöléskép"
const product = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const extension = fileURLToPath(new URL("../../../../docs/extension/product/.output/chrome-mv3/", import.meta.url))
const fixtures = fileURLToPath(new URL(".", import.meta.url))

test.setTimeout(180000)

test.beforeAll(() => {
  const build = spawnSync("bun", ["run", "build"], { cwd: product, stdio: "inherit" })
  if (build.error) throw build.error
  expect(build.status, "extension build exit code").toBe(0)
})

test("keeps the real panel open with the exact refusal reason and changes neither store nor media inventory", async () => {
  const golden = await readGolden()
  const folder = await mkdtemp(join(tmpdir(), "live-page-submit-refusal-"))
  let pageServer: CountedServer | undefined
  let service: DeskService | undefined
  let loaded: ChromeWithExtension | undefined
  let opened: OpenedPanel | undefined
  let before: ServiceInventory | undefined
  try {
    pageServer = await startCountedServer(fixtures)
    service = await startDeskService()
    loaded = await launchChromeWithExtension(extension, golden.viewport.deviceScaleFactor)
    await seedAssignedSubmission(loaded.context, service.url)
    before = await readServiceInventory(service.url)
    expect(before.ids).toHaveLength(1)
    expect(before.mediaHashes).toHaveLength(2)
    await configureDesk(loaded.context, loaded.extensionId, service.url)

    const { page, worker, tabId } = await startFixturePage(loaded, pageServer.url)
    opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    const panel = opened.panel
    await page.bringToFront()
    await expect.poll(() => panel.evaluate("document.body.innerText")).toContain(pageServer.url)
    await prepareMarkingWindow(page, panel, 1400, 900, golden.viewport.deviceScaleFactor)
    await worker.evaluate(() => {
      const original = chrome.tabs.captureVisibleTab.bind(chrome.tabs)
      const invalid = `data:image/png;base64,${btoa("not a png")}`
      let pending = true
      Object.defineProperty(chrome.tabs, "captureVisibleTab", {
        configurable: true,
        value: (...args: unknown[]) => {
          if (pending) {
            pending = false
            return Promise.resolve(invalid)
          }
          return original(...args)
        },
      })
    })
    await panel.clickText("Jelölés rajzolása")
    await expect.poll(() => panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent ?? ""'))
      .toBe("Jelölés rajzolása")
    await markElement(page, panel, "#cart-count", 1)
    await typeNote(panel, 0, golden.panel.note)

    await panel.enableNetwork()
    const responsePromise = panel.waitForResponse("/api/submissions/")
    await panel.clickText(golden.panel.submitLabel)
    const response = await responsePromise
    expect(response.status).toBe(400)
    const raw: unknown = JSON.parse(response.body)
    expect(raw).toStrictEqual({
      _tag: "SubmissionInputRefused",
      reason: "missing-or-invalid-screenshot",
      message: "Missing or invalid screenshot for mark 1.",
    })
    const body = decodeRefusal(response.body)
    expect(body.reason).toBe("missing-or-invalid-screenshot")
    expect(body.message).toBe("Missing or invalid screenshot for mark 1.")

    await expect.poll(() => panel.evaluate(`document.querySelector('[data-submit-status="error"]')?.textContent?.trim() ?? ""`))
      .toBe(refusalReason)
    const displayed = await panel.evaluate(`document.querySelector('[data-submit-status="error"]')?.textContent?.trim() ?? ""`)
    expect(displayed).toBe(refusalReason)
    expect(await panel.evaluate(`document.querySelectorAll('[data-submit-status="success"]').length`)).toBe(0)
    expect(await panel.evaluate(`document.querySelector('[data-slot="live-panel"]') !== null && document.visibilityState === "visible"`)).toBe(true)
    expect(await panel.evaluate(`document.body.innerText.includes("Beküldve")`)).toBe(false)
    const after = await readServiceInventory(service.url)
    expect(after).toStrictEqual(before)

    const panelSize = await panel.size()
    const shots = await pairShots(page, panel)
    await composeEvidence(loaded.context, shots, {
      width: 1400,
      height: 900,
      panelWidth: panelSize.width,
      filename: "live-send-error.png",
    })
  } finally {
    await opened?.close()
    await loaded?.close()
    await service?.stop()
    await pageServer?.close()
    await rm(folder, { recursive: true, force: true })
  }
})
