import { expect, test, type Page, type Request } from "@playwright/test"
import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { basename } from "node:path"
import { settings, type Pair } from "../config.ts"

const eggFonts = new URL("../../../../theme/src/themes/eggproject/assets/fonts/", import.meta.url)

function digest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex")
}

async function expectedFiles(theme: string) {
  if (theme === "klasszikus") return settings.geistFaces
  if (theme !== "eggproject") throw new Error("Missing font inventory for " + theme)
  // The theme package independently verifies these files against the design skill.
  const names = (await readdir(eggFonts)).filter(name => name.endsWith(".woff2"))
  return Object.fromEntries(await Promise.all(names.map(async name => {
    const bytes = await readFile(new URL(name, eggFonts))
    return [basename(name, ".woff2"), digest(bytes)] as const
  })))
}

async function fontFile(request: Request, origin: URL) {
  const url = new URL(request.url())
  // URL.origin is "null" in Node for all chrome-extension URLs, even for different IDs.
  expect([url.protocol, url.host], request.url()).toEqual([origin.protocol, origin.host])
  const response = await request.response()
  if (!response?.ok()) throw new Error("Failed font request: " + request.url())
  const name = basename(url.pathname).replace(/-[A-Za-z0-9_-]{8}\.woff2$/, "")
  return { name, url: request.url(), digest: digest(await response.body()) }
}

export async function proveFonts(page: Page, pair: Pair, url: string) {
  const requests: Request[] = []
  page.on("request", request => {
    if (request.resourceType() === "font") requests.push(request)
  })
  await page.goto(url)
  const button = page.getByRole("button").first()
  await expect(button).toBeVisible()
  await expect(page.locator("html")).toHaveAttribute("data-theme", pair.theme)
  await expect(page.locator("html")).toHaveAttribute("data-mode", pair.mode)
  const families = pair.theme === "klasszikus" ? ["Geist Variable"] : ["Roboto", "JetBrains Mono"]
  const primary = await button.evaluate(element => getComputedStyle(element).fontFamily.split(",")[0]?.replaceAll('"', ""))
  expect(primary).toBe(families[0])

  // First check the actual application, then request the weights and Unicode
  // subsets not used by the Hungarian labels. Never load an inactive family.
  const loaded = await page.evaluate(async active => {
    await document.fonts.ready
    const faces = [...document.fonts]
    const initial = faces.filter(face => face.status === "loaded").map(face => face.family)
    await Promise.all(faces.filter(face => active.includes(face.family)).map(face => face.load()))
    await document.fonts.ready
    return { initial, families: faces.filter(face => face.status === "loaded").map(face => face.family) }
  }, families)
  expect(loaded.initial).toContain(primary)
  const origin = new URL(url)
  const files = await Promise.all(requests.map(request => fontFile(request, origin)))
  await test.info().attach(pair.folder + "-" + basename(url) + "-fonts", {
    contentType: "application/json", body: JSON.stringify({ loaded, files }),
  })
  const expected = await expectedFiles(pair.theme)
  expect([...new Set(loaded.families)].sort()).toEqual([...families].sort())
  const names = Object.keys(expected)
  const expectedFamilies = names.map(name => {
    if (name.startsWith("geist-")) return "Geist Variable"
    if (name.startsWith("jetbrains-mono-")) return "JetBrains Mono"
    if (name.startsWith("roboto-")) return "Roboto"
    throw new Error("Unregistered font: " + name)
  })
  expect(loaded.families.sort()).toEqual(expectedFamilies.sort())
  expect(files.map(file => file.name).sort()).toEqual(names.sort())
  expect(Object.fromEntries(files.map(file => [file.name, file.digest]))).toEqual(expected)
}
