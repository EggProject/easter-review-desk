import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import { fileURLToPath } from "node:url"
import marks from "@easter-review-desk/mark-drawing/config.json" with { type: "json" }
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { selectTheme, writeExtensionTheme } from "@easter-review-desk/browser-harness/browser/theme"
import { extension } from "../../live-page-marks/config.ts"
import type { Panel } from "../../live-page-submit/panel.ts"
import type { Pair } from "../config.ts"
import { settings } from "../settings.ts"

export function extensionFor(pair: Pair) {
  return pair.theme === settings.probe.id
    ? fileURLToPath(new URL("../../../../../dist/browser/extension-probe", import.meta.url))
    : extension
}

export async function selectExtensionTheme({ context, extensionId }: ChromeWithExtension, pair: Pair) {
  if (pair.theme !== settings.probe.id) {
    await selectTheme(context, pair.theme)
    await writeExtensionTheme(context, extensionId, pair.theme)
    return
  }
  // The unregistered theme exists only in this build. The panel and reopened
  // options page must read the stored selection from their shared extension origin.
  const options = await context.newPage()
  await withRelease(async () => {
    await options.goto(`chrome-extension://${extensionId}/options.html`)
    await options.evaluate(({ key, id }) => { localStorage.setItem(key, id) },
      { key: themeConfig.storageKey, id: settings.probe.id })
  }, () => options.close())
}

function extensionState(key: string, palette: typeof marks.palette) {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const sample = document.createElement("span").style
  const action = document.querySelector('button[aria-pressed], button[type="submit"]')
  sample.color = style.getPropertyValue("--probe-action")
  if (!action || getComputedStyle(action).backgroundColor !== sample.color) {
    throw new Error("Missing probe colour on the primary extension action")
  }
  const mismatches: string[] = []
  for (const [name, tone] of Object.entries(palette)) {
    for (const [suffix, expected] of [["", tone.value], ["-foreground", tone.foreground]] as const) {
      const token = "--mark-" + name + suffix
      sample.color = ""
      sample.color = style.getPropertyValue(token)
      sample.backgroundColor = expected
      if (sample.color !== sample.backgroundColor) mismatches.push(token)
    }
  }
  return {
    theme: root.dataset.theme, mode: root.dataset.mode, system: root.hasAttribute("data-system-mode"),
    stored: localStorage.getItem(key), mismatches,
  }
}

export async function checkExtensionState(target: Page | Panel, pair: Pair) {
  if (pair.theme !== settings.probe.id) return
  const state = await target.evaluate(
    `(${extensionState.toString()})(${JSON.stringify(themeConfig.storageKey)}, ${JSON.stringify(marks.palette)})`,
  )
  expect(state).toEqual({ theme: pair.theme, mode: pair.mode, system: true, stored: pair.theme, mismatches: [] })
}
