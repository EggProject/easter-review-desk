import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import { fileURLToPath } from "node:url"
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import type { Sample } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { suite } from "../live-page-marks/config.ts"
import { markLayer, readMarks, tabIdFor, waitForLiveContent, waitForMark, workerFor } from "../live-page-marks/harness.ts"
import { typeNote } from "../live-page-submit/harness.ts"
import type { Panel } from "../live-page-submit/panel.ts"
import { checkSamples, type Mode } from "./check.ts"
import { extensionSettings } from "./config.ts"
import { labels } from "./extension-preferences.ts"

export const cartUrl = fixtureAddress + "/index.html"

export async function openCart({ context, extensionId }: ChromeWithExtension) {
  const worker = await workerFor(context, extensionId)
  await waitForLiveContent(worker)
  const cart = await context.newPage()
  for (const asset of ["index.html", "style.css", "app.js"]) {
    const path = fileURLToPath(new URL(`../live-page-marks/${asset}`, import.meta.url))
    await cart.route(`${fixtureAddress}/${asset}`, route => route.fulfill({ path }))
  }
  await cart.goto(cartUrl)
  await expect(cart.locator("#cart-count")).toHaveText("128")
  const hostLanguage = await cart.locator("html").getAttribute("lang")
  expect(hostLanguage).toBe("hu")
  return { cart, hostLanguage, tabId: await tabIdFor(worker, fixtureAddress) }
}

export async function makeMarks(cart: Page, panel: Panel, language: Language) {
  const draw = labels[language].panel.draw
  await panel.clickText(draw)
  const active = () => panel.evaluate(`document.querySelector('button[aria-pressed="true"]')?.textContent`)
  expect(await rendered(panel, active, matches(draw))).toBe(draw)
  await cart.locator("#cart-count").click()
  expect(await waitForMark(panel, 1)).toBe(true)
  await typeNote(panel, 0, extensionSettings.notes[0])
  expect(await rendered(panel, active, matches(draw))).toBe(draw)
  const row = await cart.locator("#apple").boundingBox()
  if (!row) throw new Error("Missing cart row")
  await cart.mouse.move(row.x + row.width / 4, row.y + row.height / 4)
  await cart.mouse.down()
  await cart.mouse.move(row.x + row.width * 3 / 4, row.y + row.height * 3 / 4, { steps: suite.dragSteps })
  await cart.mouse.up()
  expect(await waitForMark(panel, 2)).toBe(true)
  await typeNote(panel, 1, extensionSettings.notes[1])
  const marks = await readMarks(panel)
  expect(marks.map(mark => mark.note)).toEqual(extensionSettings.notes)
  expect(marks.map(mark => mark.image)).toEqual([true, true])
  await expect(cart.locator("desk-marks-layer")).toHaveCSS("opacity", "1")
}

export async function checkMarkLabels(panel: Panel, language: Language) {
  const number = new Intl.NumberFormat(language, { useGrouping: false })
  const { mark } = labels[language]
  const expected = extensionSettings.notes.map((note, index) => {
    const text = (template: string) => template.replace("{{position, number(useGrouping: false)}}", number.format(index + 1))
    return { note, heading: text(mark.heading), color: text(mark.color), remove: text(mark.remove), image: text(mark.image) }
  })
  const read = () => panel.evaluate(`[...document.querySelectorAll('[data-slot="mark"]')].map(card => ({
    note: card.querySelector("textarea")?.value,
    heading: card.querySelector("h2")?.textContent,
    color: card.querySelector('[id^="color-"]')?.getAttribute("aria-label"),
    remove: card.querySelector('button[aria-label]:not([id^="color-"])')?.getAttribute("aria-label"),
    image: card.querySelector("img")?.alt
  }))`)
  expect(await rendered(panel, read, matches(expected))).toEqual(expected)
}

type LayerNode = Awaited<ReturnType<typeof markLayer>>

function readLayer(node: LayerNode, path: string): Sample[] {
  if (node.localName === "style" || node.localName === "script") return []
  if (node.nodeType === 3 && node.nodeValue.trim()) return [{ path, text: node.nodeValue.trim() }]
  return node.children?.flatMap((child, index) => readLayer(child, `${path}/${child.nodeName}[${String(index)}]`)) ?? []
}

export async function checkLayer(cart: Page, hostLanguage: string | null, mode: Mode, suffix: string) {
  expect(await cart.locator("html").getAttribute("lang")).toBe(hostLanguage)
  const session = await cart.context().newCDPSession(cart)
  const samples = await withRelease(async () => {
    const root = await markLayer(session)
    return readLayer(root, "desk-marks-layer/#shadow-root")
  }, () => session.detach())
  expect(samples.map(sample => sample.text)).toEqual(["1", "2"])
  const image = mode === "live" ? undefined : await cart.screenshot({ animations: "disabled", caret: "hide" })
  await checkSamples("bovitmeny-jeloles-kep" + suffix, mode, { current: samples, history: [] }, image, [], true)
}
