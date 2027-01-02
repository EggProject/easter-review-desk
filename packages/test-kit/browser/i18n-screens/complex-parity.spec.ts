import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Page } from "@playwright/test"
import { checkActions, checkChoices, checkLayout, checkPlayback } from "./complex-events.ts"
import { complexImage, observeRecording } from "./complex-images.ts"
import { settings } from "./config.ts"
import { compareControls } from "./control-images.ts"
import { openControlWeb, withControlExtension } from "./shared-controls.ts"

const launchArguments = [settings.controlRasterizationFlag]
test.use({ launchOptions: { args: launchArguments } })
test.describe.configure({ mode: "parallel" })

async function checkComplexEvents(page: Page, language: Language) {
  const choices = await checkChoices(page, language)
  const layout = await checkLayout(page, language)
  const actions = await checkActions(page, language)
  return { choices, layout, actions }
}

async function checkPlayer(page: Page, language: Language) {
  const video = page.locator('[data-example="media-player"] video')
  await video.scrollIntoViewIfNeeded()
  await expect(video).toHaveAttribute("data-presented-frame", "0")
  await expect(video).toHaveJSProperty("duration", 8)
  return checkPlayback(page, language)
}

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    for (const part of ["controls", "playback"] as const) {
      const scenario = " complex " + part + " match the original in " + language + " " + mode
      const events = part === "controls" ? checkComplexEvents : checkPlayer
      test("web" + scenario, async ({ page, context }) => {
        await observeRecording(page)
        await openControlWeb(page, language, mode, "/", "complex-reference")
        const original = part === "controls" ? await complexImage(page, language, mode) : undefined
        const states = await events(page, language)
        const shared = await context.newPage()
        await withRelease(async () => {
          await observeRecording(shared)
          await openControlWeb(shared, language, mode, "/", "complex")
          if (original) compareControls(original, await complexImage(shared, language, mode))
          expect(await events(shared, language)).toEqual(states)
        }, () => shared.close())
      })

      for (const target of ["options", "sidepanel"] as const) {
        test(target + scenario, async () => {
          await withControlExtension(language, mode, async (tab, url) => {
            await observeRecording(tab)
            await openControlWeb(tab, language, mode, "/", "complex-reference")
            const original = part === "controls" ? await complexImage(tab, language, mode) : undefined
            const states = await events(tab, language)
            await tab.goto(url + "?controls=complex")
            if (original) compareControls(original, await complexImage(tab, language, mode))
            expect(await events(tab, language)).toEqual(states)
          }, target, launchArguments)
        })
      }
    }
  }
}
