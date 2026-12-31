import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { config } from "@easter-review-desk/browser-harness/config"
import { requirePlatform } from "./config.ts"
import { inventory } from "./inventory.ts"
import {
  afterFeedback, afterModeChange, beforeAlertChange, beforeExtensionGuide, beforeFeedback, beforeLanguage, beforePreferences,
  changedPixels, changedScreens, changes, original,
} from "./klasszikus-changes.ts"

const tag = config.goldenReaderTag
const root = new URL("../../goldens/theme-screens/", import.meta.url)
const options = ["beallitasok", "beallitasok-kulccsal"]
const folders = ["klasszikus-light", "klasszikus-dark"]
const alert = "oldalpanel-hiba"

async function approved(screen: string, digest: string) {
  const png = await readFile(new URL(screen, root))
  expect(createHash("sha256").update(png).digest("hex"), screen).toBe(digest)
  return png
}

test.beforeAll(() => { requirePlatform() })

test("change 1 applies the approved dark mode to exactly the extension screens", { tag }, async () => {
  const screens = [...options, alert, "oldalpanel-ures", "bovitmeny-elo-oldal"]
  expect(changes.mode.screens.map(({ screen }) => screen).sort())
    .toEqual(screens.map((name) => `klasszikus-dark/${name}.png`).sort())
  for (const { screen, before, after } of changes.mode.screens) {
    expect(after, screen).not.toBe(before)
    await approved(original(screen), before)
    await approved(afterModeChange(screen), after)
  }
})

test("change 2 alters only the approved alert border in each mode", { tag }, async () => {
  expect(changes.alert.screens.map(({ screen }) => screen).sort())
    .toEqual(folders.map((folder) => `${folder}/${alert}.png`).sort())
  for (const { screen, before, after, pixels } of changes.alert.screens) {
    const from = await approved(beforeAlertChange(screen), before)
    const to = await approved(beforeFeedback(screen), after)
    expect(await changedPixels(from, to), `${screen} ${changes.alert.element}`)
      .toEqual({ pixels, box: changes.alert.box })
  }
})

test("change 3 alone leaves both connection forms unchanged in both modes", { tag }, async () => {
  expect(changes.options.screens.map(({ screen }) => screen).sort())
    .toEqual(folders.flatMap((folder) => options.map((name) => `${folder}/${name}.png`)).sort())
  for (const { screen, isolated } of changes.options.screens) {
    // The isolated preview must match A. Change 1 checks the final dark form against
    // the mode-only preview, so the shared base layer cannot introduce another change.
    const mode = changes.mode.screens.find((entry) => entry.screen === screen)
    await approved(mode ? original(screen) : beforeFeedback(screen), isolated)
  }
})

test("the approved list covers every changed HTML screen and the other pre-feedback pictures match A", { tag }, async () => {
  const common = ["html", "html-ket-allapot", "html-valtozatok", "jeloles-html-kep",
    "keret-ures", "keret-sajat", "keret-media", "keret-meta"]
  const expected = folders.flatMap((folder) => common.map((name) => `${folder}/${name}.png`))
  expected.push("klasszikus-dark/html-decision-stacked.png", "klasszikus-dark/jeloles-html.png")
  expect(changes.html.screens.map(({ screen }) => screen).sort()).toEqual(expected.sort())

  // Hash each unchanged path and its PNG digest in path order, independently of the active theme list.
  const hash = createHash("sha256")
  for (const path of inventory(folders).map((entry) => entry.path).sort()) {
    // Neither selector was present in the original 100-screen comparison.
    if (changedScreens.has(path) || path.endsWith("/temavalaszto.png") ||
      changes.language.selectors.some(({ screen }) => screen === path)) continue
    const png = await readFile(new URL(beforeFeedback(path), root))
    hash.update(path).update("\0").update(createHash("sha256").update(png).digest())
  }
  expect(hash.digest("hex")).toBe(changes.unchanged)
})

for (const folder of folders) {
  test(`changes 4 and 5 match the approved HTML toolbar and page in ${folder}`, { tag }, async () => {
    // The control can move adjacent tools and wrap the row. Compare the entire screen,
    // including the toolbar, against the approved preview for this opening mode.
    for (const { screen, before, after, pixels, box } of changes.html.screens) {
      if (!screen.startsWith(`${folder}/`)) continue
      const from = await approved(original(screen), before)
      const to = await approved(beforeFeedback(screen), after)
      expect(await changedPixels(from, to), `${screen} ${changes.html.element}`).toEqual({ pixels, box })
    }
  })
}

test("the reviewed Klasszikus changes match both the prior and the accepted pictures", { tag }, async () => {
  for (const { screen, before, after } of changes.feedback) {
    expect(after, screen).not.toBe(before)
    await approved(beforeFeedback(screen), before)
    await approved(afterFeedback(screen), after)
  }
})

test("the Klasszikus logo changes preserve the last approved pictures", { tag }, async () => {
  const available = new Set(inventory(folders).map(({ path }) => path))
  expect(changes.branding.length).toBeGreaterThan(0)
  for (const { screen, before, after } of changes.branding) {
    expect(available.delete(screen), `Duplicate or unknown screen ${screen}`).toBe(true)
    const previous = original(`branding/${screen}`)
    expect(afterFeedback(screen), screen).toBe(previous)
    expect(after, screen).not.toBe(before)
    await approved(previous, before)
    await approved(beforePreferences(screen), after)
  }
})

test("the approved sidebar controls replace exactly the prior branded screens", { tag }, async () => {
  const branded = new Map(changes.branding.map(({ screen, after }) => [screen, after]))
  for (const { screen, before, after } of changes.preferences) {
    expect(branded.get(screen), screen).toBe(before)
    branded.delete(screen)
    expect(after, screen).not.toBe(before)
    await approved(beforeLanguage(screen), after)
  }
  expect([...branded.keys()]).toEqual([])
})

test("the language control is covered when closed and open in both Klasszikus modes", { tag }, async () => {
  const expected = folders.flatMap(folder => ["zarva", "nyitva"].map(state => `${folder}/nyelvvalaszto-${state}.png`))
  expect(changes.language.selectors.map(({ screen }) => screen).sort()).toEqual(expected.sort())
  for (const { screen, after } of changes.language.selectors) await approved(screen, after)
})

for (const folder of folders) {
  test(`the language changes in ${folder} match both images and the measured pixels`, { tag }, async () => {
    const available = new Set(inventory([folder]).map(({ path }) => path))
    for (const { screen, before, after, pixels, box } of changes.language.screens) {
      if (!screen.startsWith(`${folder}/`)) continue
      expect(available.delete(screen), `Duplicate or unknown screen ${screen}`).toBe(true)
      const from = await approved(beforeLanguage(screen), before)
      const to = await approved(beforeExtensionGuide(screen), after)
      expect(await changedPixels(from, to), screen).toEqual({ pixels, box })
    }
  })
}

test("the extension instructions change only the reviewed lines in all eight Klasszikus frames", { tag }, async () => {
  const frames = ["media", "meta", "sajat", "ures"]
  const expected = folders.flatMap(folder => frames.map(frame => `${folder}/keret-${frame}.png`))
  expect(changes.extensionGuide.map(({ screen }) => screen).sort()).toEqual(expected.sort())
  const approvedLanguage = new Map(changes.language.screens.map(({ screen, after }) => [screen, after]))
  for (const { screen, before, after, pixels, box } of changes.extensionGuide) {
    expect(approvedLanguage.get(screen), screen).toBe(before)
    const from = await approved(beforeExtensionGuide(screen), before)
    const to = await approved(screen, after)
    expect(await changedPixels(from, to), screen).toEqual({ pixels, box })
  }
})
