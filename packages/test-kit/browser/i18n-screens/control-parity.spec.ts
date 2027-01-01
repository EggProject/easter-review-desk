import { expect } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { checkControlEvents, checkMenuEscape } from "./control-events.ts"
import { compareControls, controlImage } from "./control-images.ts"
import { openControlWeb, withControlExtension } from "./shared-controls.ts"

for (const onEscape of ["refuse", "target", "none"] as const) {
  test("menu focus on Escape when the caller chooses " + onEscape, async ({ page }) => {
    await openControlWeb(page, "en", "light", "/", "shared", onEscape)
    await checkMenuEscape(page, onEscape)
  })
}

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test("shared web controls match the released controls in " + language + " " + mode, async ({ page, context }) => {
      await openControlWeb(page, language, mode, "/", "reference")
      const original = await controlImage(page, language, mode)
      const originalStates = await checkControlEvents(page, language)
      const shared = await context.newPage()
      await withRelease(async () => {
        await openControlWeb(shared, language, mode, "/", "shared")
        compareControls(original, await controlImage(shared, language, mode))
        expect(await checkControlEvents(shared, language)).toEqual(originalStates)
      }, () => shared.close())
    })

    for (const target of ["options", "sidepanel"] as const) {
      test(target + " controls match the web controls in " + language + " " + mode, async () => {
        await withControlExtension(language, mode, async (tab, url) => {
          // Reuse the reference tab so the extension has the same viewport and scrollbars.
          await openControlWeb(tab, language, mode, "/", "reference")
          const original = await controlImage(tab, language, mode)
          const originalStates = await checkControlEvents(tab, language)
          await tab.goto(url + "?controls=shared")
          compareControls(original, await controlImage(tab, language, mode))
          expect(await checkControlEvents(tab, language)).toEqual(originalStates)
        }, target)
      })
    }
  }
}
