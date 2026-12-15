import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { SubmissionInputRefused } from "@easter-review-desk-mcp/contract/http/submissions/responses"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { launchChromeWithExtension, type ChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { startCountedServer, type CountedServer } from "./counted-server.ts"
import { composeEvidence, pairShots } from "./evidence.ts"
import { readGolden } from "./golden.ts"
import { configureDesk, markElement, prepareMarkingWindow, readMarks, startFixturePage, typeNote } from "./harness.ts"
import { readServiceInventory, type ServiceInventory } from "./inventory.ts"
import { openPanel, type OpenedPanel } from "./panel.ts"
import { seedAssignedSubmission } from "./seed.ts"
import { startDeskService, type DeskService } from "./service.ts"
import { expectTheme } from "./theme.ts"

declare const chrome: {
  tabs: {
    captureVisibleTab(...args: unknown[]): Promise<string>
  }
}

const decodeRefusal = Schema.decodeUnknownSync(Schema.fromJsonString(SubmissionInputRefused))
const refusalReason = "Hiányzó jelöléskép"
const product = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const extension = fileURLToPath(new URL("../../../../docs/extension/product/.output/chrome-mv3/", import.meta.url))
const fixtures = fileURLToPath(new URL("../live-page-marks/", import.meta.url))

test.setTimeout(180000)

test.beforeAll(() => {
  const build = spawnSync("bun", ["run", "build"], { cwd: product, stdio: "inherit" })
  if (build.error) throw build.error
  expect(build.status, "extension build exit code").toBe(0)
})

test("keeps the real panel open with the exact refusal reason and changes neither store nor media inventory", async () => {
  const golden = await readGolden()
  let pageServer: CountedServer | undefined
  let service: DeskService | undefined
  let loaded: ChromeWithExtension | undefined
  let opened: OpenedPanel | undefined
  let before: ServiceInventory | undefined
  try {
    pageServer = await startCountedServer(fixtures)
    service = await startDeskService()
    loaded = await launchChromeWithExtension(extension, golden.viewport.deviceScaleFactor)
    const seeded = await seedAssignedSubmission(loaded.context, service.url)
    const orphan = "existing orphan"
    await writeFile(join(service.store, "orphan.png"), orphan)
    before = await readServiceInventory(service)
    expect(before.ids).toEqual([seeded.id])
    expect(before.media).toHaveLength(3)
    expect(before.media).toContainEqual({ path: "orphan.png", hash: createHash("sha256").update(orphan).digest("hex") })
    await configureDesk(loaded.context, loaded.extensionId, service.url)

    const { page, worker, tabId } = await startFixturePage(loaded, pageServer)
    opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    const panel = opened.panel
    await page.bringToFront()
    await expect.poll(() => panel.evaluate("document.body.innerText")).toContain(pageServer.url)
    await prepareMarkingWindow(page, panel, 1400, 900, golden.viewport.deviceScaleFactor)
    await worker.evaluate(() => {
      const original = chrome.tabs.captureVisibleTab.bind(chrome.tabs)
      const invalid = `data:image/png;base64,${btoa("not a png")}`
      let captures = 0
      Object.defineProperty(chrome.tabs, "captureVisibleTab", {
        configurable: true,
        value: (...args: unknown[]) => {
          captures += 1
          if (captures === 2) {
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
    await markElement(page, panel, "#cart-count", 2)
    const [valid, invalid] = await readMarks(panel)
    expect(valid?.naturalWidth).toBeGreaterThan(0)
    expect(invalid?.naturalWidth).toBe(0)

    await panel.enableNetwork()
    const responsePromise = panel.waitForResponse("/api/submissions/")
    await panel.clickText(golden.panel.submitLabel)
    const response = await responsePromise
    expect(response.status).toBe(400)
    const raw: unknown = JSON.parse(response.body)
    expect(raw).toStrictEqual({
      _tag: "SubmissionInputRefused",
      reason: "missing-or-invalid-screenshot",
      message: refusalReason,
    })
    const body = decodeRefusal(response.body)
    expect(body.reason).toBe("missing-or-invalid-screenshot")
    expect(body.message).toBe(refusalReason)

    await expect.poll(() => panel.evaluate(`document.querySelector('[data-submit-status="error"]')?.textContent ?? ""`))
      .toBe(refusalReason)
    const displayed = await panel.evaluate(`document.querySelector('[data-submit-status="error"]')?.textContent ?? ""`)
    expect(displayed).toBe(refusalReason)
    expect(displayed).toBe(body.message)
    await expectTheme(panel, '[data-submit-status="error"]', {
      "background-color": "var(--card)", color: "var(--destructive)", "border-radius": "var(--radius)",
    })
    await expectTheme(panel, '[data-submit-status="error"] [data-slot="alert-description"]', {
      color: "color-mix(in oklab, var(--destructive) 90%, transparent)",
    })
    expect(await panel.evaluate(`document.querySelectorAll('[data-submit-status="success"]').length`)).toBe(0)
    expect(await panel.evaluate(`document.querySelector('[data-slot="live-panel"]') !== null && document.visibilityState === "visible"`)).toBe(true)
    expect(await panel.evaluate(`document.body.innerText.includes("Beküldve")`)).toBe(false)
    const after = await readServiceInventory(service)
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
    const cleanup = await Promise.allSettled([opened?.close(), loaded?.close(), service?.stop(), pageServer?.close()])
    const failures = cleanup.filter((result) => result.status === "rejected")
    if (failures.length > 0) throw new AggregateError(failures.map((result): unknown => result.reason), "Cleanup failed")
  }
})
