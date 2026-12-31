import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { expect, type Page } from "@playwright/test"
import { Schema } from "effect"
import english from "@easter-review-desk/translation-catalogues/locales/en/common.json" with { type: "json" }
import hungarian from "@easter-review-desk/translation-catalogues/locales/hu/common.json" with { type: "json" }
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { collectScript, observe } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { contains, matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { panelUrl } from "../extension-flows/preferences-fixture.ts"
import { expectEmptyDraft } from "../live-page-submit/harness.ts"
import type { Panel } from "../live-page-submit/panel.ts"
import { activeLanguage, checkSamples, checkScreen, type Mode } from "./check.ts"
import { extensionSettings, fixtureTexts } from "./config.ts"
import { invalid, refusal } from "./extension-chrome.ts"
import { cartUrl, checkLayer, checkMarkLabels, makeMarks } from "./extension-marks.ts"
import { type Inspect, labels } from "./extension-preferences.ts"

const samples = Schema.Array(Schema.Struct({ path: Schema.String, text: Schema.String }))
const decode = Schema.decodeUnknownSync(Schema.Struct({ current: samples, history: samples }))
const server = { hu: hungarian.server, en: english.server }

interface Inspection {
  panel: Panel
  cart: Page
  mode: Mode
  suffix: string
  inspect: Inspect
  submit: (reply: typeof refusal) => Promise<void>
  hostLanguage: string | null
}

async function scan({ panel, mode, suffix }: Inspection, name: string) {
  expect(await panel.evaluate("document.documentElement.lang")).toBe(activeLanguage(mode))
  await panel.movePoint(0, 0)
  await panel.evaluate("document.fonts.ready.then(() => true)")
  const image = mode === "live" ? undefined : await panel.screenshot()
  const { current, history } = decode(await panel.evaluate(collectScript))
  await checkSamples(name + suffix, mode, { current: [...current], history: [...history] }, image,
    [cartUrl, ...fixtureTexts("browser/live-page-submit/service.ts"), ...extensionSettings.notes])
}

async function checkFailure(
  state: Inspection, initial: Language, reply: typeof refusal, screen: string, description: (language: Language) => string,
) {
  const { panel, submit, inspect } = state
  const [response] = await Promise.all([
    panel.waitForResponse(submissionsRoutes.submit + "/"), submit(reply), panel.clickText(labels[initial].submit.send),
  ])
  expect(response.status).toBe(reply.status)
  expect(response.body).toBe(reply.body)
  const message = () => panel.evaluate(`document.querySelector('[data-submit-status="error"]')?.textContent`)
  expect(await rendered(panel, message, matches(description(initial)))).toBe(description(initial))
  await inspect(async language => {
    expect(await rendered(panel, message, matches(description(language)))).toBe(description(language))
    expect(await panel.evaluate("document.body.innerText")).not.toContain("PRIVATE")
    await scan(state, screen)
  })
}

export async function inspectPanel(state: Inspection) {
  const { cart, panel, mode, inspect, suffix, hostLanguage } = state
  const initial = mode === "en" ? "en" : "hu"
  const title = () => panel.evaluate(`document.querySelector('[data-slot="panel-header"] p')?.textContent`)
  expect(await rendered(panel, title, matches(cartUrl))).toBe(cartUrl)
  await panel.clickSelector("#session-select")
  const popup = '[data-slot="select-content"][data-open]'
  const sessions = () => panel.evaluate(`document.querySelector('${popup}')?.innerText`)
  expect(await rendered(panel, sessions, contains("s-w27"))).toContain("s-w27")
  await panel.clickSelector(`${popup} [role="option"]:first-child`)
  const expanded = () => panel.evaluate(`document.querySelector("#session-select")?.getAttribute("aria-expanded")`)
  expect(await rendered(panel, expanded, matches("false"))).toBe("false")
  await inspect(async language => {
    await expectEmptyDraft(panel, labels[language].panel.none, labels[language].submit.send)
    await scan(state, "oldalpanel-ures")
  })

  await makeMarks(cart, panel, initial)
  await inspect(async language => {
    await checkMarkLabels(panel, language)
    await checkLayer(cart, hostLanguage, mode, suffix)
    await scan(state, "bovitmeny-elo-oldal")
  })
  await checkFailure(state, initial, refusal, "oldalpanel-elutasitas", language => server[language].submission.screenshot)
  await checkFailure(state, initial, invalid, "oldalpanel-hibas-valasz", language => server[language].invalidResponse)
}

// Keep the connected options page and dock open while the second panel receives the missing-key response.
export async function unauthorizedPanel(
  loaded: ChromeWithExtension, cart: Page, origin: string, mode: Mode, suffix: string, inspect: Inspect,
) {
  const panel = await loaded.context.newPage()
  await withRelease(async () => {
    await observe(panel)
    await cart.bringToFront()
    await panel.route(origin + eventsRoutes.stream, route => route.fulfill({ status: 401 }))
    const [response] = await Promise.all([
      panel.waitForResponse(origin + eventsRoutes.stream), panel.goto(panelUrl(loaded)),
    ])
    expect(response.status()).toBe(401)
    const error = panel.locator('[data-choices-status="error"]')
    await expect(error).toHaveText(labels[mode === "en" ? "en" : "hu"].error.unauthorized)
    await inspect(async language => {
      await expect(error).toHaveText(labels[language].error.unauthorized)
      await checkScreen(panel, "oldalpanel-hiba" + suffix, mode, [cartUrl])
    })
  }, () => panel.close())
}
