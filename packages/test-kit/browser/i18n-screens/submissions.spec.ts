import { expect } from "@playwright/test"
import { seedDesk } from "@easter-review-desk/test-fixtures/extension-flows/uploads"
import { scene, submissionsScene } from "../../goldens/extension-flows/scenes.ts"
import { catalogues } from "../app-routes/decision-language.ts"
import { openAssignment, openSubmissions } from "../extension-flows/cards.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { activeLanguage, checkScreen, modes } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { initial, prepareWeb, switchWeb } from "./web.ts"

const test = seededTest(seedDesk, scene.clock)
test.describe.configure({ mode: "parallel" })
test.use({ viewport: submissionsScene.viewport })

for (const mode of modes) {
  for (const assignment of [false, true]) {
    const name = assignment ? "bekuldesek-hozzarendeles" : "bekuldesek"
    test(name + " " + mode, async ({ page, deskUrl }) => {
      await prepareWeb(page, deskUrl, mode, scene.clock)
      await page.goto(deskUrl)
      const title = catalogues[initial(mode)].navigation.submissions
      await openSubmissions(page, title)
      if (assignment) await openAssignment(page, title)
      await switchWeb(page, deskUrl, mode)
      const labels = catalogues[activeLanguage(mode)].navigation
      if (assignment) await expect(page.getByRole("dialog", { name: labels.submission.title })).toBeVisible()
      else await expect(page.getByRole("region", { name: labels.submissions, exact: true })).toBeVisible()
      await checkScreen(page, name, mode, fixtureTexts("fixtures/prototype/snapshot.json"))
    })
  }
}
