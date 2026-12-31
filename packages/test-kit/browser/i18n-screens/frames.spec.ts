import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { seededTest } from "../review-flows/shared/service.ts"
import { openFrame, openIncompleteRound, seedFrames, variants } from "../theme-screens/scenes/frames.ts"
import { checkScreen, modes } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { initial, prepareWeb, switchWeb } from "./web.ts"

const fixtures = fixtureTexts("browser/theme-screens/scenes/frames.ts", "browser/app-routes/fixtures.ts")
const test = seededTest(seedFrames, queue.clock)
test.describe.configure({ mode: "parallel" })
test.use({ launchOptions: { args: [scaleArgument] } })

for (const mode of modes) {
  for (const [index, variant] of variants.entries()) {
    const name = "keret-" + variant.name
    test(name + " " + mode, async ({ page, deskUrl, seed }) => {
      await prepareWeb(page, deskUrl, mode, queue.clock)
      await openFrame(page, deskUrl, seed.ids, index, initial(mode))
      await switchWeb(page, deskUrl, mode)
      await checkScreen(page, name, mode, [...fixtures, ...seed.ids.values()])
    })
  }
  for (const [name, missing] of [["nem-talalhato", "review"], ["html-nem-elerheto", "entry"]] as const) {
    test(name + " " + mode, async ({ page, deskUrl, seed }) => {
      await prepareWeb(page, deskUrl, mode, queue.clock)
      await openIncompleteRound(page, deskUrl, seed.decisionId, missing, initial(mode))
      await switchWeb(page, deskUrl, mode)
      await checkScreen(page, name, mode, [...fixtures, seed.decisionId])
    })
  }
}
