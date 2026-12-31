import { expect, type Page } from "@playwright/test"
import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { emulateMode } from "@easter-review-desk/browser-harness/browser/theme"
import type { Panel } from "../../live-page-submit/panel.ts"

// Run the same measurement in the options page and the docked panel's CDP target.
function backgrounds() {
  const root = document.documentElement
  const original = root.dataset.mode
  const field = document.querySelector("input[type=url], textarea")
  if (!original || !field?.checkVisibility()) throw new Error("Missing extension mode or editable field")
  const sample = document.createElement("span")
  sample.hidden = true
  const pixel = new OffscreenCanvas(1, 1).getContext("2d")
  if (!pixel) throw new Error("Missing canvas for the background opacity check")
  document.body.append(sample)
  try {
    const read = (mode: string) => {
      root.dataset.mode = mode
      for (const transition of field.getAnimations()) {
        if (transition instanceof CSSTransition) transition.finish()
      }
      const paper = getComputedStyle(document.body).backgroundColor
      pixel.clearRect(0, 0, 1, 1)
      pixel.fillStyle = paper
      pixel.fillRect(0, 0, 1, 1)
      if (pixel.getImageData(0, 0, 1, 1).data[3] !== 255) throw new Error("Translucent extension body: " + paper)
      const style = getComputedStyle(field)
      const token = style.getPropertyValue("--input").trim()
      if (!CSS.supports("color", token)) throw new Error("Missing input colour in " + mode)
      sample.style.backgroundColor = `color-mix(in oklab, ${token} 30%, transparent)`
      return { paper, field: style.backgroundColor, mix: getComputedStyle(sample).backgroundColor }
    }
    const light = read("light")
    const dark = read("dark")
    if (dark.field !== dark.mix || dark.field === light.mix || dark.field === "oklab(0.922 0 0 / 0.3)") {
      throw new Error("Expected the dark input colour at 30%: " + JSON.stringify({ light, dark }))
    }
    if (light.field === dark.field || light.paper === dark.paper) throw new Error("The extension ignored the mode change")
    return { light, dark }
  } finally {
    root.dataset.mode = original
    sample.remove()
  }
}

export async function checkExtensionModes(target: Page | Panel) {
  const measure = async (mode: "light" | "dark") => {
    await emulateMode(target, mode)
    const current = () => target.evaluate("document.documentElement.dataset.mode")
    expect(await rendered(target, current, matches(mode))).toBe(mode)
    expect(await target.evaluate("matchMedia('(prefers-color-scheme: dark)').matches")).toBe(mode === "dark")
    return target.evaluate(`(${backgrounds.toString()})()`)
  }
  await withRelease(async () => {
    const light = await measure("light")
    expect(await measure("dark")).toEqual(light)
  }, () => emulateMode(target, "light"))
}

function alertBorder() {
  const alert = document.querySelector('[data-slot="alert"][data-choices-status="error"]')
  if (!alert?.checkVisibility()) throw new Error("Missing panel notification")
  const style = getComputedStyle(alert)
  const sample = document.createElement("span")
  sample.style.color = style.getPropertyValue("--border")
  if (!sample.style.color) throw new Error("Missing alert border colour")
  document.body.append(sample)
  try {
    const token = getComputedStyle(sample).color
    return {
      distinct: token !== style.color,
      edges: ["top", "right", "bottom", "left"].filter(edge =>
        style.getPropertyValue(`border-${edge}-color`) !== token ||
        Number.parseFloat(style.getPropertyValue(`border-${edge}-width`)) <= 0),
    }
  } finally {
    sample.remove()
  }
}

export async function checkAlertBorder(panel: Panel) {
  expect(await panel.evaluate(`(${alertBorder.toString()})()`)).toEqual({ distinct: true, edges: [] })
}
