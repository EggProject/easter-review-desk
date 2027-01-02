import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { expect } from "@playwright/test"
import { extensionSettings, settings } from "./config.ts"
import { saveAddress, signInAndOut, usePanel } from "./extension-screens-events.ts"
import { compareControls } from "./control-images.ts"
import { compareSettings, panelImage, settingsImage } from "./extension-screens-images.ts"
import { withControlExtension } from "./shared-controls.ts"

const launchArguments = [settings.controlRasterizationFlag]
test.describe.configure({ mode: "parallel" })

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test("extension settings keep address actions and sign in without a key in " + language + " " + mode, async () => {
      await withControlExtension(language, mode, async (page, url) => {
        await page.setViewportSize(extensionSettings.panel)
        const requested: string[] = []
        page.on("request", request => {
          if (/^https?:/.test(request.url())) requested.push(request.resourceType())
        })
        await page.goto(url + "?controls=connection-reference")
        const reference = await settingsImage(page, language, mode)
        const saved = await saveAddress(page, language)
        await page.goto(url + "?controls=connection")
        compareSettings(reference, await settingsImage(page, language, mode))
        expect(await saveAddress(page, language)).toEqual(saved)
        await signInAndOut(page, language)
        expect(requested).toEqual([])
      }, "options", launchArguments)
    })

    test("extension panel matches the original drawing, marks and submission in " + language + " " + mode, async () => {
      await withControlExtension(language, mode, async (page, url) => {
        await page.goto(url + "?controls=panel-reference")
        const reference = await panelImage(page, language, mode)
        const states = await usePanel(page, language)
        await page.goto(url + "?controls=panel")
        const current = await panelImage(page, language, mode)
        expect(await usePanel(page, language)).toEqual(states)
        compareControls(reference.upper, current.upper)
        compareControls(reference.lower, current.lower)
      }, "sidepanel", launchArguments)
    })
  }
}
