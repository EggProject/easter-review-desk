import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import type { Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type CDPSession, type Page } from "@playwright/test"
import { Option, Schema } from "effect"
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { preferenceEvidence } from "@easter-review-desk/browser-harness/browser/preferences"
import { contains, matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { emulateMode } from "@easter-review-desk/browser-harness/browser/theme"
import { panelReady, waitForTarget } from "../live-page-marks/panel.ts"
import { attachPanel, type Panel } from "../live-page-submit/panel.ts"
import { flows } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { cacheKeys, expectAppearance, panelUrl } from "./preferences-fixture.ts"

declare const chrome: {
  tabs: { getCurrent(): Promise<{ id: number }> }
  sidePanel: { open(options: { tabId: number }): Promise<void> }
}

const decodeNetwork = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Union([
  Schema.Struct({
    method: Schema.Literal("Network.requestWillBeSent"),
    params: Schema.Struct({ requestId: Schema.String, request: Schema.Struct({ method: Schema.String, url: Schema.String }) }),
  }),
  Schema.Struct({
    method: Schema.Literal("Network.responseReceived"),
    params: Schema.Struct({ requestId: Schema.String, response: Schema.Struct({ status: Schema.Number }) }),
  }),
])))

// Only the docked target is attached to this session. Pair its GETs to their
// responses so the options page or an earlier read cannot satisfy a Desk edit.
function panelReads(session: CDPSession, url: string, count: number) {
  const requests = new Set<string>()
  const statuses: number[] = []
  const finished = Promise.withResolvers<number[]>()
  function message(event: { message: string }) {
    const decoded = decodeNetwork(event.message)
    if (Option.isNone(decoded)) return
    const reply = decoded.value
    if (reply.method === "Network.requestWillBeSent") {
      const { request, requestId } = reply.params
      if (request.url === url + preferencesPath && request.method === "GET") requests.add(requestId)
    } else if (requests.delete(reply.params.requestId)) {
      statuses.push(reply.params.response.status)
      if (statuses.length === count) {
        session.off("Target.receivedMessageFromTarget", message)
        finished.resolve(statuses)
      }
    }
  }
  session.on("Target.receivedMessageFromTarget", message)
  return finished.promise
}

export async function dockedPanel(
  loaded: ChromeWithExtension, options: Page, url: string,
  run: (panel: Panel, read: (count: number) => Promise<number[]>) => Promise<void>,
) {
  const session = await loaded.context.browser()?.newBrowserCDPSession()
  if (!session) throw new Error("Missing browser CDP session")
  await withRelease(async () => {
    await options.bringToFront()
    await options.evaluate(async () => chrome.sidePanel.open({ tabId: (await chrome.tabs.getCurrent()).id }))
    const target = await waitForTarget(session, panelUrl(loaded))
    const panel = await attachPanel(session, target.targetId)
    await withRelease(async () => {
      await panel.evaluate(panelReady)
      await emulateMode(panel, "light")
      await panel.enableNetwork()
      await rendered(panel, () => panel.evaluate("document.body.innerText"), contains("Még nincs beállítva"))
      expect(await panel.evaluate('matchMedia("(prefers-color-scheme: light)").matches')).toBe(true)
      expect(await panel.evaluate('document.querySelectorAll("select, [role=switch], input[type=radio]").length')).toBe(0)
      await run(panel, count => panelReads(session, url, count))
    }, () => panel.detach())
  }, () => session.detach())
}

export async function expectLive(
  panel: Panel, options: Page, theme: string, mode: Mode, evidence?: string, savedMode: Mode | "system" = mode,
) {
  const cache = evidence === "disconnected" ? [null, null] : [theme, savedMode]
  const read = () => panel.evaluate(`({
    theme: document.documentElement.dataset.theme,
    mode: document.documentElement.dataset.mode,
    cache: ${JSON.stringify(cacheKeys)}.map(key => localStorage.getItem(key))
  })`)
  const expected = { theme, mode, cache }
  await Promise.all([
    expectAppearance(options, theme, mode, cache),
    rendered(panel, read, matches(expected)).then(value => { expect(value).toEqual(expected) }),
  ])
  if (!evidence) return
  // The new attributes are observable before the inherited text colours settle.
  await panel.evaluate(`(async () => {
    await document.fonts.ready
    const transitions = document.getAnimations().filter(animation => animation instanceof CSSTransition)
    await Promise.allSettled(transitions.map(transition => transition.finished))
    return true
  })()`)
  await preferenceEvidence("extension-panel-" + evidence, await panel.screenshot())
  await preferenceEvidence("extension-options-" + evidence, await options.screenshot(flows.screenshot))
}
