import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { expect, type CDPSession, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { entryModule } from "@easter-review-desk/browser-harness/browser/entry-module"
import { preferenceEvidence, preferenceResponse } from "@easter-review-desk/browser-harness/browser/preferences"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { extension } from "../live-page-marks/config.ts"
import { expectAppearance } from "./preferences-fixture.ts"

function pausedRequest(session: CDPSession) {
  const request = Promise.withResolvers<string>()
  session.once("Fetch.requestPaused", event => { request.resolve(event.requestId) })
  return request.promise
}

async function intercept(page: Page, url: string, run: (session: CDPSession) => Promise<void>) {
  const session = await page.context().newCDPSession(page)
  await withRelease(async () => {
    await session.send("Fetch.enable", { patterns: [{ urlPattern: url, requestStage: "Request" }] })
    await run(session)
  }, () => session.detach())
}

export async function reopenBeforeMain(panel: Page, address: string, background: string) {
  const main = entryModule(await readFile(join(extension, "sidepanel.html"), "utf8"), address)
  await intercept(panel, main, async session => {
    const [requestId] = await Promise.all([pausedRequest(session), panel.goto(address, { waitUntil: "commit" })])
    await withRelease(async () => {
      const first = await panel.evaluate(async () => {
        if (document.readyState === "loading") {
          await new Promise(resolve => { document.addEventListener("readystatechange", resolve, { once: true }) })
        }
        const styles = document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')
        await Promise.all([...styles].filter(link => !link.sheet).map(link => new Promise((resolve, reject) => {
          link.addEventListener("load", resolve, { once: true })
          link.addEventListener("error", reject, { once: true })
        })))
        return {
          theme: document.documentElement.dataset.theme, mode: document.documentElement.dataset.mode,
          empty: document.getElementById("root")?.childNodes.length, ready: document.readyState,
          background: getComputedStyle(document.body).backgroundColor,
        }
      })
      expect(first).toEqual({ theme: "klasszikus", mode: "dark", empty: 0, ready: "interactive", background })
      const shot = await session.send("Page.captureScreenshot")
      await preferenceEvidence("extension-panel-reopened", Buffer.from(shot.data, "base64"))
    }, () => session.send("Fetch.continueRequest", { requestId }))
    await expect(panel.locator("[data-slot=live-panel]")).toBeVisible()
  })
}

export async function missNotification(panel: Page, address: string, origin: string, change: () => Promise<void>) {
  const stream = origin + eventsRoutes.stream
  await intercept(panel, stream, async session => {
    const [requestId, initial] = await Promise.all([
      pausedRequest(session), preferenceResponse(panel, "GET"), panel.goto(address),
    ])
    expect(initial.status()).toBe(200)
    await expectAppearance(panel, "klasszikus", "dark", ["klasszikus", "dark"])
    const retry = pausedRequest(session)
    await session.send("Fetch.failRequest", { requestId, errorReason: "ConnectionFailed" })
    await expect(panel.locator("[data-choices-status=error]")).toContainText("nem érhető el")
    const reconnect = await retry
    await change()
    expect(await panel.locator("html").getAttribute("data-theme")).toBe("klasszikus")
    const [snapshot, recovered] = await Promise.all([
      panel.waitForResponse(stream), preferenceResponse(panel, "GET"),
      session.send("Fetch.continueRequest", { requestId: reconnect }),
    ])
    expect(snapshot.status()).toBe(200)
    expect(recovered.status()).toBe(200)
    await expectAppearance(panel, "eggproject", "dark", ["eggproject", "dark"])
    await expect(panel.locator("[data-choices-status=error]")).toHaveCount(0)
  })
}
