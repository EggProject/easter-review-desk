import { test as base } from "@playwright/test"
import { history } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/history"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { seededTest } from "../review-flows/shared/service.ts"
import { htmlArchive, imageArchive, openArchive, stackFrames, stackImages } from "../theme-screens/scenes/history.ts"
import { checkScreen, modes } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { initial, prepareWeb, switchWeb } from "./web.ts"

base.describe.configure({ mode: "parallel" })
base.use({ viewport: history.viewport, launchOptions: { args: [scaleArgument] } })

for (const { name, populate, stack } of [
  { name: "decision-stacked", populate: imageArchive, stack: stackImages },
  { name: "html-decision-stacked", populate: htmlArchive, stack: stackFrames },
]) {
  const test = seededTest(populate, queue.clock)
  for (const mode of modes) {
    test(name + " " + mode, async ({ page, deskUrl, seed }) => {
      await prepareWeb(page, deskUrl, mode, queue.clock)
      await openArchive(page, deskUrl, seed, initial(mode))
      await stack(page, initial(mode))
      await page.mouse.move(0, 0)
      await switchWeb(page, deskUrl, mode)
      const content = populate === imageArchive
        ? fixtureTexts("fixtures/review-flows/ordinary-viewers/history.ts", "browser/app-routes/fixtures.ts")
        : fixtureTexts("fixtures/extension-flows/history.ts", "fixtures/prototype/snapshot.json", "packages/test-kit/goldens/extension-flows/scenes.ts")
      await checkScreen(page, name, mode, [seed.id, ...content])
    })
  }
}
