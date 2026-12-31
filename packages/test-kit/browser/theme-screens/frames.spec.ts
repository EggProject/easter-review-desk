import { expect, test as base } from "@playwright/test"
import { modes, type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { chooseMode } from "@easter-review-desk/browser-harness/browser/preferences"
import { scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { seededTest } from "../review-flows/shared/service.ts"
import { checkScreen, pairs, screenPairs, prepare, screenLaunch, settings } from "./config.ts"
import { measureFrame, openFrame, openIncompleteRound, seedFrames, switchFrame, variants } from "./scenes/frames.ts"

const seeded = seededTest(seedFrames, queue.clock, base)
seeded.describe.configure({ mode: "parallel" })
// Native DPR keeps Chromium from halving the viewport of an origin-keyed frame.
const args = [scaleArgument, ...screenLaunch.args]
const test = seeded.extend({ launchOptions: { args } })

for (const host of modes) {
  const native = seeded.extend({ launchOptions: { args: host === "dark" ? [...args, settings.darkModeFlag] : args } })
  for (const [index, variant] of variants.entries()) {
    native(`native ${host} HTML switching ${variant.name}`, async ({ context, deskUrl, seed }) => {
      await context.clock.setFixedTime(new Date(queue.clock))
      const hashes = new Map<Mode, string>()
      for (const pair of pairs) {
        const page = await context.newPage()
        try {
          await prepare(page, pair)
          const frame = await openFrame(page, deskUrl, seed.ids, index)
          await switchFrame(page, frame, pair, host, variant.name, hashes)
          // All four pages share the same user. A saved explicit mode overrides the next emulated scheme.
          await chooseMode(page, "Rendszer")
        } finally {
          await page.close()
        }
      }
    })
  }
}

for (const pair of screenPairs) {
  test.describe(pair.folder, () => {
    test.beforeEach(async ({ page }) => {
      await prepare(page, pair)
      await page.clock.setFixedTime(new Date(queue.clock))
    })

    for (const [index, variant] of variants.entries()) {
      test(`HTML frame ${variant.name}`, async ({ page, deskUrl, seed }) => {
        const rendered = await openFrame(page, deskUrl, seed.ids, index)
        // Capture the Desk before Playwright scrolls the full frame into view.
        await checkScreen(page, pair, `keret-${variant.name}`)
        const frame = await measureFrame(rendered)
        console.log("Frame rendering", JSON.stringify({ pair: pair.folder, variant: variant.name, ...frame }))
      })
    }

    test("missing review", async ({ page, deskUrl, seed }) => {
      await openIncompleteRound(page, deskUrl, seed.decisionId, "review")
      await checkScreen(page, pair, "nem-talalhato")
    })

    test("missing HTML entry", async ({ page, deskUrl, seed }) => {
      await openIncompleteRound(page, deskUrl, seed.decisionId, "entry")
      await expect(page.getByRole("group", { name: "HTML-oldal színsémája" })).toHaveCount(0)
      await checkScreen(page, pair, "html-nem-elerheto")
    })
  })
}
