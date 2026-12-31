import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { expect, type BrowserContext, type Page } from "@playwright/test"
import { markKey, markNote } from "@easter-review-desk/test-fixtures/extension-flows/marks"
import { viewers } from "../../goldens/extension-flows/scenes.ts"
import { variantsScene } from "../../goldens/extension-flows/variants.ts"
import { observe } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { catalogues } from "../app-routes/decision-language.ts"
import { bridgeTest, drawButton } from "../extension-flows/chrome.ts"
import { scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { readFrames, widthProblems } from "../extension-flows/frames.ts"
import { settleEnlargement } from "../review-flows/ordinary-viewers/scenes.ts"
import { settings } from "../theme-screens/config.ts"
import { markImageName, showFrames, showMark, showVariants } from "../theme-screens/scenes/html.ts"
import { activeLanguage, checkScreen, modes } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { connectAccount, labels } from "./extension-preferences.ts"
import { initial, switchWeb } from "./web.ts"

const content = fixtureTexts("fixtures/prototype/snapshot.json", "packages/test-kit/goldens/extension-flows/scenes.ts")
const screens = [
  ...viewers.map(({ filename, key, frames }) => ({
    name: filename.replace(/\.png$/, ""), key, show: (page: Page, language: Language) => showFrames(page, frames, language),
  })),
  { name: "html-valtozatok", key: variantsScene.key, show: showVariants },
  { name: "jeloles-html", key: markKey, show: (page: Page, language: Language) => showMark(page, false, language) },
  { name: "jeloles-html-kep", key: markKey, show: (page: Page, language: Language) => showMark(page, true, language) },
]

function configureBridge(language: Language) {
  return async (context: BrowserContext, extensionId: string, origin: string) => {
    const options = await context.newPage()
    // The single-user fixture accepts a local key and shares its preferences with the web client.
    const key = crypto.randomUUID()
    try {
      await options.goto(`chrome-extension://${extensionId}/options.html`)
      const read = await connectAccount(options, origin, key, "hu", language)
      expect(await read.json()).toStrictEqual({ theme: null, mode: null, language })
      await options.reload()
      await expect(options.locator("html")).toHaveAttribute("lang", language)
      const form = labels[language].options
      await expect(options.getByLabel(form.address, { exact: true })).toHaveValue(origin)
      await expect(options.getByLabel(form.key, { exact: true })).toHaveValue(key)
    } finally {
      await options.close()
    }
  }
}

const test = bridgeTest(undefined, [settings.rasterFlag])
// The unextended browser needs the same native scale as Chrome with the extension.
test.use({ launchOptions: { args: [scaleArgument] } })
for (const mode of modes) {
  for (const { name, key, show } of screens) {
    test(mode + " " + name, async ({ chrome, deskUrl, seed }) => {
      const id = seed.ids.get(key)
      if (!id) throw new Error("Missing HTML review " + key)
      const language = initial(mode)
      const saved = await chrome.context.request.patch(deskUrl + preferencesPath, { data: { language } })
      expect(saved.status()).toBe(200)
      expect(await saved.json()).toStrictEqual({ theme: null, mode: null, language })
      await observe(chrome.context)
      const page = await chrome.open(deskUrl, deskUrl + "/?review=" + id, configureBridge(language))
      await expect(page.locator("html")).toHaveAttribute("lang", language)
      await show(page, language)
      await switchWeb(page, deskUrl, mode)
      await page.mouse.move(0, 0)
      const active = activeLanguage(mode)
      if (name === "jeloles-html") {
        await expect(page.getByRole("textbox", { name: catalogues[active].editors.mark.note, exact: true })).toHaveValue(markNote)
      }
      if (name === "jeloles-html-kep") {
        await expect(page.getByRole("dialog", { name: markImageName(active), exact: true })).toBeVisible()
        await settleEnlargement(page)
      }
      await checkScreen(page, name, mode, [id, markNote, ...content])
    })
  }
}

async function checkCaptureHelp(page: Page, deskUrl: string, reason: "missing" | "address") {
  await expect(page.frameLocator("iframe").locator("#row-apron")).toBeVisible()
  await expect(page.locator("#splash")).toHaveCount(0)
  for (const language of ["hu", "en"] as const) {
    if (language === "en") await switchWeb(page, deskUrl, "live")
    const labels = catalogues[language].editors.html
    const title = reason === "missing" ? labels.extensionNeeded : labels.addressUnsupported
    const hint = reason === "missing" ? labels.extensionHint : labels.addressHint
    const alert = page.getByRole("alert").filter({ hasText: title })
    await expect(alert.getByText(hint, { exact: true })).toBeVisible()
    await expect(drawButton(page, language)).toBeDisabled()
    expect(widthProblems(await readFrames(page), "fit", 1)).toEqual([])
    await expect(page.frameLocator("iframe").locator("#summary")).toBeInViewport()
    await expect(page.getByRole("button", { name: /^1 Agent /u })).toBeVisible()
    await expect(page.getByRole("button", { name: /^2 Agent /u })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: test.info().outputPath(reason + "-" + language + ".png"), animations: "disabled", scale: "css" })
  }
}

test("missing extension instructions follow a live language change", async ({ page, deskUrl, seed }) => {
  const id = seed.ids.get(markKey)
  if (!id) throw new Error("Missing HTML review " + markKey)
  await page.goto(deskUrl + "/?review=" + id)
  await checkCaptureHelp(page, deskUrl, "missing")
})

test("refused address instructions follow a live language change", async ({ chrome, otherDeskUrl, deskUrl, seed }) => {
  const id = seed.ids.get(markKey)
  if (!id) throw new Error("Missing HTML review " + markKey)
  const page = await chrome.open(otherDeskUrl, deskUrl + "/?review=" + id)
  await checkCaptureHelp(page, deskUrl, "address")
})
