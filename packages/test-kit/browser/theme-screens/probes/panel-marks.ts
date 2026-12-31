import { expect, type Page } from "@playwright/test"
import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import type { Panel } from "../../live-page-submit/panel.ts"
import { markPalette } from "./marks.ts"
import { checkLayer, markLayer, waitForRedraw } from "./marks-layer.ts"

const trigger = '[data-slot="mark"] [id^="color-"]'

async function chooseColor(panel: Panel, color: string) {
  await panel.clickSelector(trigger)
  const option = `[data-slot="select-content"][data-open] [role="option"]:has(.bg-mark-${color})`
  const ready = () => panel.evaluate(`!!document.querySelector(${JSON.stringify(option)})`)
  await rendered(panel, ready, matches(true))
  await panel.clickSelector(option)
  const expanded = () => panel.evaluate(`document.querySelector('${trigger}')?.getAttribute("aria-expanded")`)
  await rendered(panel, expanded, matches("false"))
}

// The cart is external. Only the closed overlay and its matching panel swatch belong to Desk.
export async function checkLiveMarks(page: Page, panel: Panel) {
  const palette = await markPalette(page)
  const blue = palette.find(tone => tone.name === "blue")
  if (!blue) throw new Error("Missing default mark colour")
  const session = await page.context().newCDPSession(page)
  await withRelease(async () => {
    await session.send("DOM.enable")
    await session.send("CSS.enable")
    let layer = await markLayer(session)
    let previous = blue.value
    for (const selected of [blue, ...palette.filter(tone => tone !== blue)]) {
      if (selected !== blue) {
        await chooseColor(panel, selected.name)
        await waitForRedraw(session, layer.nodeId, previous)
        layer = await markLayer(session)
      }
      previous = selected.value
      const swatch = await panel.evaluate(`getComputedStyle(document.querySelector('${trigger} > span')).backgroundColor`)
      expect(swatch).toBe(selected.value)
      await checkLayer(session, layer, [selected, blue], blue)
    }
  }, () => session.detach())
}
