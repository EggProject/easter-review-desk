import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Page } from "@playwright/test"
import { checkActions, checkChoices, checkLayout, checkPlayback } from "./complex-events.ts"
import { complexImage, observeRecording } from "./complex-images.ts"
import { compareControls } from "./control-images.ts"
import { openControlWeb, withControlExtension } from "./shared-controls.ts"

async function checkComplexEvents(page: Page, language: Language) {
  const choices = await checkChoices(page, language)
  const layout = await checkLayout(page, language)
  const actions = await checkActions(page, language)
  const playback = await checkPlayback(page, language)
  return { choices, layout, actions, playback }
}

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    const scenario = " complex controls match the original in " + language + " " + mode
    test("web" + scenario, async ({ page, context }) => {
      await observeRecording(page)
      await openControlWeb(page, language, mode, "/", "complex-reference")
      const original = await complexImage(page, language, mode)
      const states = await checkComplexEvents(page, language)
      const shared = await context.newPage()
      await withRelease(async () => {
        await observeRecording(shared)
        await openControlWeb(shared, language, mode, "/", "complex")
        compareControls(original, await complexImage(shared, language, mode))
        expect(await checkComplexEvents(shared, language)).toEqual(states)
      }, () => shared.close())
    })

    for (const target of ["options", "sidepanel"] as const) {
      test(target + scenario, async () => {
        await withControlExtension(language, mode, async (tab, url) => {
          await observeRecording(tab)
          await openControlWeb(tab, language, mode, "/", "complex-reference")
          const original = await complexImage(tab, language, mode)
          const states = await checkComplexEvents(tab, language)
          await tab.goto(url + "?controls=complex")
          compareControls(original, await complexImage(tab, language, mode))
          expect(await checkComplexEvents(tab, language)).toEqual(states)
        }, target)
      })
    }
  }
}
