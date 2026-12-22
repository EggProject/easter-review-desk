import { expect } from "@playwright/test"
import { launchChromeWithExtension } from "../../../src/browser/extension-loader.ts"
import { withRelease } from "../../../src/browser/rendered.ts"
import { fixtureAddress } from "../../../src/config.ts"
import { suite } from "../../live-page-marks/config.ts"
import { workerFor } from "../../live-page-marks/harness.ts"
import { checkScreen, prepare, settings, type Pair } from "../config.ts"
import { checkColors } from "../probes/colors.ts"
import { inspectProbe } from "../probes/extra.ts"
import { checkExtensionState, extensionFor, selectExtensionTheme } from "../probes/extra-extension.ts"
import { checkExtensionModes } from "./extension-styles.ts"

declare const chrome: {
  runtime: {
    getManifest(): { options_ui?: { page: string; open_in_tab?: boolean } }
    openOptionsPage(): Promise<void>
  }
}

const fixtureKey = "desk-fixture-key"

export async function showOptions(pair: Pair) {
  const loaded = await launchChromeWithExtension(extensionFor(pair), suite.scale, [settings.rasterFlag], pair.mode)
  await withRelease(async () => {
    const { context, extensionId } = loaded
    await selectExtensionTheme(loaded, pair)
    const page = await context.newPage()
    await prepare(page, pair)
    const optionsUrl = `chrome-extension://${extensionId}/options.html`
    await page.goto(optionsUrl)
    const address = page.getByLabel("A Desk szerver címe")
    const key = page.getByLabel("API-kulcs")
    await expect(address).toHaveValue("")
    await expect(key).toHaveValue("")
    if (!await address.evaluate(input => input.matches(":focus"))) await page.keyboard.press("Tab")
    await expect(address).toBeFocused()
    await checkExtensionState(page, pair)
    await checkScreen(page, pair, "beallitasok")
    await address.fill(fixtureAddress)
    await key.fill(fixtureKey)
    await expect(key).toHaveAttribute("type", "password")
    await page.getByRole("button", { name: "Mentés" }).click()
    await expect(page.getByRole("status")).toHaveText("Beállítások mentve.")
    await checkScreen(page, pair, "beallitasok-kulccsal")

    // Leave the options page so Chrome cannot focus an already open copy.
    await page.goto("chrome://extensions/")
    const worker = await workerFor(context, extensionId)
    expect(await worker.evaluate(() => chrome.runtime.getManifest().options_ui))
      .toMatchObject({ page: "options.html", open_in_tab: true })
    const [opened] = await Promise.all([
      context.waitForEvent("page"),
      worker.evaluate(() => chrome.runtime.openOptionsPage()),
    ])
    await expect(opened).toHaveURL(optionsUrl)
    await expect(page).toHaveURL("chrome://extensions/")
    await expect(opened.getByLabel("A Desk szerver címe")).toHaveValue(fixtureAddress)
    const storedKey = opened.getByLabel("API-kulcs")
    await expect(storedKey).toHaveAttribute("type", "password")
    await expect(storedKey).toHaveValue(fixtureKey)
    if (pair.theme === settings.probe.id) {
      await opened.mouse.move(0, 0)
      await checkColors(opened)
      await checkExtensionState(opened, pair)
      expect(await opened.evaluate(inspectProbe)).toBe(true)
    }
    await opened.getByRole("button", { name: "Mentés" }).click()
    await expect(opened.getByRole("status")).toHaveText("Beállítások mentve.")
    if (pair.mode === "light") await checkExtensionModes(opened)
  }, () => loaded.close())
}
