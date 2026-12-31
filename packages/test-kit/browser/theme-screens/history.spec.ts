import { test as raw } from "@playwright/test"
import { history } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/history"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { seededTest } from "../review-flows/shared/service.ts"
import { checkScreen, screenPairs, prepare, screenLaunch } from "./config.ts"
import { htmlArchive, imageArchive, openArchive, stackFrames, stackImages } from "./scenes/history.ts"

raw.describe.configure({ mode: "parallel" })
raw.use({ viewport: history.viewport, launchOptions: { args: [scaleArgument, ...screenLaunch.args] } })
for (const { name, populate, stack } of [
  { name: "decision-stacked", populate: imageArchive, stack: stackImages },
  { name: "html-decision-stacked", populate: htmlArchive, stack: stackFrames },
]) {
  const test = seededTest(populate, queue.clock, raw)
  for (const pair of screenPairs) {
    test(pair.folder + " " + name, async ({ page, deskUrl, seed }) => {
      await prepare(page, pair)
      await page.clock.setFixedTime(new Date(queue.clock))
      await openArchive(page, deskUrl, seed)
      await stack(page)
      await page.mouse.move(0, 0)
      await checkScreen(page, pair, name)
    })
  }
}
