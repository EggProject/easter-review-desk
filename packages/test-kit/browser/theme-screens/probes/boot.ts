import { themeConfig, type Mode } from "@easter-review-desk/theme/config"
import { expect } from "@playwright/test"
import { Schema } from "effect"
import { mkdir, writeFile } from "node:fs/promises"
import { pixels } from "../../review-flows/shared/compare.ts"
import { settings } from "../config.ts"

const directory = new URL(`../../../../../docs/evidence/${settings.bootEvidence}/`, import.meta.url)

export async function evidence(name: string, image: Buffer) {
  await mkdir(directory, { recursive: true })
  await writeFile(new URL(name + ".png", directory), image)
}

export function entryModule(html: string, start: string) {
  const sources = [...html.matchAll(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/g)]
  const source = sources[0]?.[1]
  if (!source || sources.length !== 1) throw new Error("Expected one main module in " + start)
  return new URL(source, start).href
}

// Runs in Chrome while the parser can finish but the module and DOMContentLoaded cannot.
async function measure(key: string, mode: Mode) {
  if (document.readyState === "loading") {
    await new Promise(resolve => {
      document.addEventListener("readystatechange", resolve, { once: true })
    })
  }
  const styles = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
  await Promise.all(styles.filter(link => !link.sheet).map(link => new Promise((resolve, reject) => {
    link.addEventListener("load", resolve, { once: true })
    link.addEventListener("error", reject, { once: true })
  })))
  const root = document.documentElement
  if (!root.dataset.theme || !root.dataset.mode) throw new Error("Missing theme or mode before main module")
  const css = getComputedStyle(root)
  const canvas = document.createElement("canvas")
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Missing sRGB canvas")
  const pixel = (colour: string) => {
    if (!CSS.supports("color", colour)) throw new Error("Missing or invalid colour: " + colour)
    context.fillStyle = colour
    context.fillRect(0, 0, 1, 1)
    return new DataView(context.getImageData(0, 0, 1, 1).data.buffer).getUint32(0, true)
  }
  return {
    theme: root.dataset.theme, mode: root.dataset.mode, system: root.hasAttribute("data-system-mode"),
    host: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    stored: localStorage.getItem(key), ready: document.readyState, empty: document.getElementById("root")?.childNodes.length,
    module: document.querySelector<HTMLScriptElement>('script[type="module"]')?.src,
    expected: pixel(css.getPropertyValue(mode === "light" ? "--ep-slate-50" : "--ep-bg")),
    background: pixel(css.getPropertyValue("--background")), body: pixel(getComputedStyle(document.body).backgroundColor),
  }
}

const readColours = Schema.decodeUnknownSync(Schema.Struct({
  expected: Schema.Number, background: Schema.Number, body: Schema.Number,
}))

export async function proveBoot(
  target: { evaluate(expression: string): Promise<unknown>; screenshot(): Promise<Buffer> },
  name: string, module: string, host: Mode, initial: Mode | "system",
) {
  const mode = initial === "system" ? host : initial
  const state = await target.evaluate(`(${measure.toString()})(${JSON.stringify(themeConfig.storageKey)}, "${mode}")`)
  expect(state).toMatchObject({
    theme: "eggproject", mode, system: initial === "system", host, stored: null, ready: "interactive", empty: 0, module,
  })
  const { expected, background, body } = readColours(state)
  expect(background).toBe(expected)
  expect(body).toBe(expected)
  // document.fonts.ready can wait for load, which depends on the withheld module.
  // This surface contains no text. Verify every pixel of the actual first capture.
  const image = await target.screenshot()
  await evidence(name + "-before", image)
  const raster = pixels(image)
  expect(raster.data.length).toBeGreaterThan(0)
  expect(raster.data.findIndex(value => value !== expected), name + " first pixel outside the background").toBe(-1)
  console.log("Before main module", JSON.stringify({ name, state }))
}
