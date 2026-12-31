import { test as raw } from "@playwright/test"
import { seedDesk } from "@easter-review-desk/test-fixtures/extension-flows/uploads"
import { scene, submissionScenes, submissionsScene } from "../../goldens/extension-flows/scenes.ts"
import { openAssignment, openSubmissions } from "../extension-flows/cards.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { checkScreen, screenPairs, prepare, screenLaunch } from "./config.ts"

const test = seededTest(seedDesk, scene.clock, raw)
test.describe.configure({ mode: "parallel" })
test.use({ launchOptions: screenLaunch, viewport: submissionsScene.viewport })

for (const pair of screenPairs) {
  for (const { filename, dialog } of submissionScenes) {
    const name = filename.replace(/\.png$/, "")
    test(pair.folder + " " + name, async ({ page, deskUrl }) => {
      await prepare(page, pair)
      await page.clock.setFixedTime(new Date(scene.clock))
      await page.goto(deskUrl)
      await openSubmissions(page)
      if (dialog) await openAssignment(page)
      await checkScreen(page, pair, name)
    })
  }
}
