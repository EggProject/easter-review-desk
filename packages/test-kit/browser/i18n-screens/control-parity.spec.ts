import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { checkControlEvents } from "./control-events.ts"
import { compareControls, controlImage } from "./control-images.ts"
import { openControlWeb, withControlExtension } from "./shared-controls.ts"

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test("shared web controls match the released controls in " + language + " " + mode, async ({ page, context }) => {
      await openControlWeb(page, language, mode, "/", "reference")
      const original = await controlImage(page, language, mode)
      await checkControlEvents(page, language)
      const shared = await context.newPage()
      await withRelease(async () => {
        await openControlWeb(shared, language, mode, "/", "shared")
        compareControls(original, await controlImage(shared, language, mode))
        await checkControlEvents(shared, language)
      }, () => shared.close())
    })

    test("extension controls match the web controls in " + language + " " + mode, async () => {
      await withControlExtension(language, mode, async (tab, url) => {
        // Use the same headed Chrome tab so both pages have the same scrollbar and viewport.
        await openControlWeb(tab, language, mode, "/", "reference")
        const original = await controlImage(tab, language, mode)
        await tab.goto(url + "?controls=shared")
        compareControls(original, await controlImage(tab, language, mode))
        await checkControlEvents(tab, language)
      })
    })
  }
}
