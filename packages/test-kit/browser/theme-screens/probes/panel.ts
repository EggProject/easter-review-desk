import { expect } from "@playwright/test"
import { captureStable } from "@easter-review-desk/browser-harness/browser/cdp-capture"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import type { Panel } from "../../live-page-submit/panel.ts"
import type { Pair } from "../config.ts"
import { settings } from "../settings.ts"
import { inspectColors } from "./colors.ts"
import { contrastProbe } from "./contrast.ts"
import { inspectProbe } from "./extra.ts"
import { checkExtensionState } from "./extra-extension.ts"

// The capture hides carets. Restore the actual CSS before inspecting their colours.
export async function capturePanel(panel: Panel, attempts: number) {
  const saved = `globalThis["${crypto.randomUUID()}"]`
  await panel.evaluate(`${saved} = [...document.querySelectorAll("input,textarea,[contenteditable]")]
    .map(({ style }) => [style, style.getPropertyValue("caret-color"), style.getPropertyPriority("caret-color")]); true`)
  return withRelease(() => captureStable(panel, attempts), () => panel.evaluate(`
    for (const [style, value, priority] of ${saved}) style.setProperty("caret-color", value, priority)
    delete ${saved}`))
}

export async function checkPanelStyles(panel: Panel, pair: Pair, screen: string) {
  if (pair.theme === settings.probe.id) {
    await checkExtensionState(panel, pair)
    expect(await panel.evaluate(`(${inspectProbe.toString()})()`)).toBe(true)
  }
  const colors = await panel.evaluate(`(${inspectColors.toString()})()`)
  expect.soft(colors, screen + " colours").toEqual([])
  if (pair.theme !== "eggproject") return

  const probe = `globalThis["${crypto.randomUUID()}"]`
  await panel.evaluate(`${probe} = (${contrastProbe.toString()})(); true`)
  await withRelease(async () => {
    await panel.evaluate(`${probe}.start()`)
    while (await panel.evaluate(`${probe}.next()`)) {
      await panel.pressTab()
      await panel.evaluate(`${probe}.read()`)
    }
  }, async () => {
    const violations = await panel.evaluate(`(() => {
      try { return ${probe}.restore() } finally { delete ${probe} }
    })()`)
    expect.soft(violations, screen + " contrast").toEqual([])
  })
}
