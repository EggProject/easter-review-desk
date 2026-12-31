import { test as raw } from "@playwright/test"
import { seedViewers, viewerUploads } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/uploads"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { openProduct, settle } from "../review-flows/ordinary-viewers/scenes.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { checkScreen, screenPairs, prepare, screenLaunch } from "./config.ts"
import { checkMobileSettings } from "./scenes/mobile-settings.ts"
import { viewers } from "./scenes/viewers.ts"

const test = seededTest(async (url) => {
  const { reviews, submissions } = await samples()
  return seedViewers(url, await viewerUploads(reviews), submissions)
}, queue.clock, raw)
test.describe.configure({ mode: "parallel" })
test.use({ launchOptions: screenLaunch })

for (const pair of screenPairs) {
  for (const { filename, sample, viewport, show } of viewers) {
    const name = filename.replace(/\.png$/, "")
    test(pair.folder + " " + name, async ({ page, deskUrl, seed }) => {
      const id = seed.get(sample)
      if (!id) throw new Error("Missing viewer " + sample)
      if (viewport) await page.setViewportSize(viewport)
      await prepare(page, pair)
      await openProduct(page, deskUrl, id)
      await show(page)
      await settle(page)
      await checkScreen(page, pair, name)
      if (name === "keppar-mobil") await checkMobileSettings(page, pair)
    })
  }
}
