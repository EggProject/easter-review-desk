import { contains, rendered, matches } from "@easter-review-desk/browser-harness/browser/rendered"
import { product, extension } from "../live-page-marks/config.ts"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { evidenceUrl, suite } from "./config.ts"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { SubmissionInputRefused } from "@easter-review-desk/http-contract/submissions/responses"
import { expect, test, type BrowserContext } from "@playwright/test"
import { pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startCountedServer } from "./counted-server.ts"
import { composeEvidence, pairShots } from "./evidence.ts"
import { readGolden } from "./golden.ts"
import { configureDesk, markElement, prepareMarkingWindow, readMarks, startFixturePage, typeNote } from "./harness.ts"
import { readServiceInventory } from "./inventory.ts"
import { openPanel, type Panel } from "./panel.ts"
import { seedAssignedSubmission } from "./seed.ts"
import { joinDeskAndChrome, startDeskService, type DeskService } from "./service.ts"
import { expectTheme } from "./theme.ts"

declare const chrome: {
  tabs: {
    captureVisibleTab(...args: unknown[]): Promise<string>
  }
}

const decodeRefusal = Schema.decodeUnknownSync(Schema.fromJsonString(SubmissionInputRefused))
const refusalReason = "Hiányzó jelöléskép"
const refusalDescription = "A jelölés képe hiányzik vagy hibás."
const fixtures = fileURLToPath(new URL("../live-page-marks/", import.meta.url))


test.beforeAll(() => {
  const build = prebuiltExtension(product)
  expect(build.status, "extension build exit code").toBe(0)
})

async function seedInventory(service: DeskService, context: BrowserContext) {
  const assigned = await seedAssignedSubmission(context, service.url)
  const orphan = Buffer.from("existing orphan")
  await writeFile(join(service.store, "orphan.png"), orphan)
  const snapshot = await readServiceInventory(service)
  expect(snapshot.ids).toEqual([assigned.id])
  expect(snapshot.media).toHaveLength(3)
  expect(snapshot.media).toContainEqual({ path: "orphan.png", hash: createHash("sha256").update(orphan).digest("hex") })
  return snapshot
}

async function checkRefusal(panel: Panel, submitLabel: string) {
  await panel.enableNetwork()
  const pending = panel.waitForResponse(`${submissionsRoutes.submit}/`)
  await panel.clickText(submitLabel)
  const { status, body } = await pending
  expect(status).toBe(400)
  const reply: unknown = JSON.parse(body)
  expect(reply).toStrictEqual({
    _tag: "SubmissionInputRefused",
    reason: "missing-or-invalid-screenshot",
    message: refusalReason,
  })
  const refusal = decodeRefusal(body)
  expect(refusal.reason).toBe("missing-or-invalid-screenshot")
  expect(refusal.message).toBe(refusalReason)

  const alert = '[data-submit-status="error"]'
  const message = () => panel.evaluate(`document.querySelector('${alert}')?.textContent ?? ""`)
  expect(await rendered(panel, message, matches(refusalDescription))).toBe(refusalDescription)
  const displayed = await message()
  expect(displayed).toBe(refusalDescription)
  const panelText = await panel.evaluate("document.body.innerText")
  expect(panelText).not.toContain(refusal.message)
  expect(panelText).not.toContain(refusal.reason)
  await expectTheme(panel, alert, {
    "background-color": "var(--card)", color: "var(--destructive)", "border-radius": "var(--radius)",
  })
  await expectTheme(panel, `${alert} [data-slot="alert-description"]`, {
    color: "color-mix(in oklab, var(--destructive) 90%, transparent)",
  })
  expect(await panel.evaluate(`document.querySelectorAll('[data-submit-status="success"]').length`)).toBe(0)
  expect(await panel.evaluate(`document.querySelector('[data-slot="live-panel"]') !== null && document.visibilityState === "visible"`)).toBe(true)
  expect(await panel.evaluate(`document.body.innerText.includes("Beküldve")`)).toBe(false)
}

test("keeps the real panel open with the exact refusal reason and changes neither store nor media inventory", async () => {
  const { viewport, panel: labels } = await readGolden()
  const fixture = await startCountedServer(fixtures)
  const release: Array<() => Promise<void>> = [() => fixture.close()]
  try {
    const { loaded, service } = await joinDeskAndChrome(
      startDeskService(),
      launchChromeWithExtension(extension, viewport.deviceScaleFactor),
    )
    release.push(() => loaded.close(), () => service.stop())
    await pinChrome(loaded)
    const before = await seedInventory(service, loaded.context)
    await configureDesk(loaded.context, loaded.extensionId, service.url)
    const { page, worker, tabId } = await startFixturePage(loaded, fixture)
    const opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    release.push(() => opened.close())
    const { panel } = opened
    await page.bringToFront()
    expect(await rendered(panel, () => panel.evaluate("document.body.innerText"), contains(fixture.url))).toContain(fixture.url)
    const { refusalWidth: width, refusalHeight: height } = suite
    await prepareMarkingWindow(page, panel, width, height, viewport.deviceScaleFactor)
    const dock = await panel.size()
    expect(dock.width).toBeGreaterThan(0)
    expect(await page.evaluate(() => innerWidth)).toBe(width - dock.width)

    await worker.evaluate(() => {
      const capture = chrome.tabs.captureVisibleTab.bind(chrome.tabs)
      let count = 0
      Object.defineProperty(chrome.tabs, "captureVisibleTab", {
        configurable: true,
        value: (...args: unknown[]) => ++count === 2
          ? Promise.resolve(`data:image/png;base64,${btoa("not a png")}`)
          : capture(...args),
      })
    })
    const draw = "Jelölés rajzolása"
    await panel.clickText(draw)
    const active = () => panel.evaluate(`document.querySelector('button[aria-pressed="true"]')?.textContent ?? ""`)
    expect(await rendered(panel, active, matches(draw))).toBe(draw)
    await markElement(page, panel, "#cart-count", 1)
    await typeNote(panel, 0, labels.note)
    await markElement(page, panel, "#cart-count", 2)
    const [first, second] = await readMarks(panel)
    expect(first?.naturalWidth).toBeGreaterThan(0)
    expect(second?.naturalWidth).toBe(0)

    await checkRefusal(panel, labels.submitLabel)
    expect(await readServiceInventory(service)).toStrictEqual(before)
    expect(await panel.size()).toEqual(dock)
    await composeEvidence(evidenceUrl, loaded.context, await pairShots(page, panel), {
      width, height, panelWidth: dock.width, filename: "live-send-error.png",
    })
  } finally {
    const results = await Promise.allSettled(release.map(close => close()))
    const errors = results.flatMap((result): unknown[] => result.status === "rejected" ? [result.reason] : [])
    if (errors.length) throw new AggregateError(errors, "Cleanup failed")
  }
})

test("releases the surviving fixture when the Desk or Chrome cannot start", async () => {
  const released: string[] = []
  const release = (name: string) => {
    released.push(name)
    return Promise.resolve()
  }
  const failure = new Error("fixture unavailable")
  await expect(joinDeskAndChrome(Promise.reject(failure), Promise.resolve({ close: () => release("chrome") })))
    .rejects.toMatchObject({ errors: [failure] })
  await expect(joinDeskAndChrome(Promise.resolve({ stop: () => release("desk") }), Promise.reject(failure)))
    .rejects.toMatchObject({ errors: [failure] })
  expect(released).toEqual(["chrome", "desk"])
})
