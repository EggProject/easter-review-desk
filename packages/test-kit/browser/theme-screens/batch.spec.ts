import { expect, test as raw } from "@playwright/test"
import { batch } from "@easter-review-desk/test-fixtures/review-flows/batch/batch"
import { batchUpload, seedBatch } from "@easter-review-desk/test-fixtures/review-flows/batch/seed"
import { parts, play, scenes } from "../review-flows/batch/scenes.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { checkScreen, screenPairs, prepare, screenLaunch } from "./config.ts"

const test = seededTest(async (url) => seedBatch(url, await batchUpload()), batch.clock, raw)
test.describe.configure({ mode: "parallel" })
test.use({ launchOptions: screenLaunch })

for (const pair of screenPairs) {
  for (const scene of scenes) {
    const name = scene.replace(/\.png$/, "")
    test(pair.folder + " " + name, async ({ page, deskUrl }) => {
      await prepare(page, pair)
      await page.clock.setFixedTime(new Date(batch.clock))
      await page.goto(deskUrl)
      await play(page, scene)
      if (scene === "sorozat-rendben-kerdes.png") {
        await expect(parts(page).dialog.getByRole("button", { name: "Mégse", exact: true })).toBeFocused()
      }
      await checkScreen(page, pair, name)
    })
  }
}
