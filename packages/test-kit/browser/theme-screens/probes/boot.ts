import { themeConfig, type Mode } from "@easter-review-desk/theme/config"
import { expect, type Locator, type Page, type Route } from "@playwright/test"
import { Schema } from "effect"
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { entryModule } from "@easter-review-desk/browser-harness/browser/entry-module"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { pixels } from "../../review-flows/shared/compare.ts"
import { settings } from "../config.ts"

const directory = new URL(`../../../../../docs/evidence/${settings.bootEvidence}/`, import.meta.url)

export async function evidence(name: string, image: Buffer) {
  await mkdir(directory, { recursive: true })
  await writeFile(new URL(name + ".png", directory), image)
}

const builds = {
  system: new URL("../../../../../apps/web/dist/", import.meta.url),
  light: new URL("../../../../../dist/browser/web-boot-light/", import.meta.url),
  dark: new URL("../../../../../dist/browser/web-boot-dark/", import.meta.url),
}

// The page and the names of the scripts that the build wrote beside it.
export async function readBuild(initial: keyof typeof builds) {
  const assets = new URL("assets/", builds[initial]), scripts = (await readdir(assets)).filter(name => name.endsWith(".js"))
  return {
    index: await readFile(new URL("index.html", builds[initial]), "utf8"),
    scripts: await Promise.all(scripts.map(async name => ({ name, text: await readFile(new URL(name, assets), "utf8") }))),
  }
}

export async function beforeMain<T>(page: Page, initial: keyof typeof builds, inspect: (main: string) => Promise<T>) {
  const directory = fileURLToPath(builds[initial])
  const index = join(directory, "index.html")
  const main = entryModule(await readFile(index, "utf8"), fixtureAddress)
  const held = Promise.withResolvers<Route>()
  await page.route(fixtureAddress + "/**", route => {
    const url = route.request().url()
    if (url === main) {
      held.resolve(route)
      return
    }
    const { pathname } = new URL(url)
    return route.fulfill({ path: pathname === "/login" ? index : join(directory, pathname) })
  })
  await page.goto(fixtureAddress + "/login", { waitUntil: "commit" })
  const route = await held.promise
  return withRelease(() => inspect(main), () => route.fulfill({ path: join(directory, new URL(main).pathname) }))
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
  name: string, module: string, host: Mode, initial: Mode | "system", splash?: Locator,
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
  const first = await target.screenshot()
  await evidence(name + "-before", first)
  let image = first
  if (splash) {
    await expect(splash).toHaveCSS("background-color", "rgb(17, 17, 20)")
    const { data } = pixels(first)
    // The raster reads the approved RGBA bytes as little-endian words.
    expect(data[0]).toBe(0xff141111)
    const logo = { ink: 0xff30120a, paper: 0xffdae7ec, sapphire: 0xffe05b2e, gold: 0xff63b5e3 }
    for (const [color, pixel] of Object.entries(logo)) expect(data.includes(pixel), color).toBe(true)
    // Keep the original all-pixels check of the underlying theme, before releasing the module.
    await splash.evaluate(element => { element.style.visibility = "hidden" })
    image = await withRelease(() => target.screenshot(), () => splash.evaluate(element => {
      element.style.removeProperty("visibility")
    }))
    await evidence(name + "-underlay", image)
  }
  const raster = pixels(image)
  expect(raster.data.length).toBeGreaterThan(0)
  expect(raster.data.findIndex(value => value !== expected), name + " first pixel outside the background").toBe(-1)
  console.log("Before main module", JSON.stringify({ name, state }))
}
