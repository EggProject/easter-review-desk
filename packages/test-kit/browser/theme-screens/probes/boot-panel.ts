import { type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type CDPSession, type Page } from "@playwright/test"
import { Schema } from "effect"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { captureStable } from "@easter-review-desk/browser-harness/browser/cdp-capture"
import { contains, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { extension } from "../../live-page-marks/config.ts"
import { attachPanel } from "../../live-page-submit/panel.ts"
import { settings } from "../config.ts"
import { entryModule } from "@easter-review-desk/browser-harness/browser/entry-module"
import { evidence, proveBoot } from "./boot.ts"

declare const chrome: {
  tabs: { getCurrent(): Promise<{ id: number }> }
  sidePanel: { open(options: { tabId: number }): Promise<void> }
}

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  id: Schema.optional(Schema.Number), method: Schema.optional(Schema.String),
  params: Schema.optional(Schema.Unknown), error: Schema.optional(Schema.Struct({ message: Schema.String })),
})))
const paused = Schema.decodeUnknownSync(Schema.Struct({
  requestId: Schema.String, request: Schema.Struct({ url: Schema.String }), resourceType: Schema.String,
}))

// The docked panel is a separate target, not a Playwright Page. Install Fetch
// before Chrome starts it, using a child session on the browser connection.
async function intercept(session: CDPSession, targetId: string, waiting: string, url: string) {
  const { sessionId } = await session.send("Target.attachToTarget", { targetId, flatten: false })
  const held = Promise.withResolvers<ReturnType<typeof paused>>()
  const pending = new Map<number, ReturnType<typeof Promise.withResolvers<undefined>>>()
  let sequence = 0
  session.on("Target.receivedMessageFromTarget", event => {
    if (event.sessionId !== sessionId) return
    const reply = decode(event.message)
    if (reply.method === "Fetch.requestPaused") held.resolve(paused(reply.params))
    if (reply.id === undefined) return
    const result = pending.get(reply.id)
    pending.delete(reply.id)
    if (reply.error) result?.reject(new Error(reply.error.message))
    else result?.resolve(undefined)
  })
  async function send(method: string, params: Record<string, unknown> = {}) {
    const id = ++sequence
    const result = Promise.withResolvers<undefined>()
    pending.set(id, result)
    await session.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) })
    await result.promise
  }
  await send("Fetch.enable", { patterns: [{ urlPattern: url, requestStage: "Request" }] })
  await session.send("Target.detachFromTarget", { sessionId: waiting })
  await send("Runtime.runIfWaitingForDebugger")
  const request = await held.promise
  expect(request.resourceType).toBe("Script")
  expect(request.request.url).toBe(url)
  return () => send("Fetch.continueRequest", { requestId: request.requestId })
}

export async function provePanel(page: Page, host: Mode, stored: string | null) {
  const session = await page.context().browser()?.newBrowserCDPSession()
  if (!session) throw new Error("Missing browser CDP session")
  const url = entryModule(await readFile(join(extension, "sidepanel.html"), "utf8"), page.url())
  await withRelease(async () => {
    const target = Promise.withResolvers<{ targetId: string; waiting: string }>()
    session.on("Target.attachedToTarget", ({ targetInfo, waitingForDebugger, sessionId }) => {
      if (waitingForDebugger) target.resolve({ targetId: targetInfo.targetId, waiting: sessionId })
    })
    // In Chromium a side panel starts as "other" and becomes "page" upon navigation.
    await session.send("Target.setAutoAttach", {
      autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: "other" }],
    })
    const [, { targetId, release }] = await Promise.all([
      page.evaluate(async () => chrome.sidePanel.open({ tabId: (await chrome.tabs.getCurrent()).id })),
      target.promise.then(async ({ targetId, waiting }) => ({
        targetId, release: await intercept(session, targetId, waiting, url),
      })),
    ])
    const panel = await attachPanel(session, targetId)
    await withRelease(async () => {
      const initial = stored === "klasszikus" ? "system" : "dark"
      await withRelease(() => proveBoot(panel, "panel-" + host, url, host, initial, undefined, stored), release)
      await rendered(panel, () => panel.evaluate("document.body.innerText"), contains("Még nincs beállítva a Desk szerver címe"))
      const labels = () => panel.evaluate(`[...document.querySelectorAll("button")].map(b => b.textContent.trim())`)
      expect(await labels())
        .toEqual(["Jelölés rajzolása", "Nincs megadva", "Nincs megadva", "Beállítások megnyitása", "Beküldés"])
      expect(await panel.evaluate(`document.querySelectorAll('select, input[type="radio"], [role="switch"]').length`)).toBe(0)
      expect(await panel.evaluate(`document.documentElement.dataset.mode`)).toBe(initial === "system" ? host : "dark")
      expect(await panel.evaluate(`document.documentElement.hasAttribute("data-system-mode")`)).toBe(initial === "system")
      expect(await panel.evaluate(`document.documentElement.dataset.theme`)).toBe("eggproject")
      await evidence("panel-" + host, await captureStable(panel, settings.captureAttempts))
    }, () => panel.detach())
  }, () => session.detach())
}
