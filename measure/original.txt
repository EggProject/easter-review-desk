import { test as raw, type Page } from "@playwright/test"
import { markKey } from "../../fixtures/extension-flows/marks.ts"
import { viewers } from "../../goldens/extension-flows/scenes.ts"
import { variantsScene } from "../../goldens/extension-flows/variants.ts"
import { bridgeTest } from "../extension-flows/chrome.ts"
import { settleEnlargement } from "../review-flows/ordinary-viewers/scenes.ts"
import { checkScreen, prepare, screenPairs, settings } from "./config.ts"
import { showFrames, showMark, showVariants } from "./scenes/html.ts"

const screens = [
  ...viewers.map(({ filename, key, frames }) => ({
    name: filename.replace(/\.png$/, ""), key, show: (page: Page) => showFrames(page, frames),
  })),
  { name: "html-valtozatok", key: variantsScene.key, show: showVariants },
  { name: "jeloles-html", key: markKey, show: (page: Page) => showMark(page, false) },
  { name: "jeloles-html-kep", key: markKey, show: (page: Page) => showMark(page, true) },
]

raw.describe.configure({ mode: "parallel" })
for (const pair of screenPairs) {
  // The bridge runs in the extension, while the review UI is served by the Desk.
  const appearance = pair.theme === settings.probe.id
    ? { mode: pair.mode, theme: settings.themes[0], preparePage: (page: Page) => prepare(page, pair) }
    : pair
  const test = bridgeTest(appearance, [settings.rasterFlag])
  for (const { name, key, show } of screens) {
    test(pair.folder + " " + name, async ({ chrome, deskUrl, seed }) => {
      const id = seed.ids.get(key)
      if (!id) throw new Error("Missing HTML review " + key)
      const page = await chrome.open(deskUrl, deskUrl + "/?review=" + id)
      await show(page)
      await page.mouse.move(0, 0)
      // Wait for decoded images and the remaining page transitions.
      if (name === "jeloles-html-kep") await settleEnlargement(page)
      await checkScreen(page, pair, name)
    })
  }
}
