import { batch } from "@easter-review-desk/test-fixtures/review-flows/batch/batch"
import { batchUpload, seedBatch } from "@easter-review-desk/test-fixtures/review-flows/batch/seed"
import { play, scenes } from "../review-flows/batch/scenes.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { checkScreen, modes } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { initial, prepareWeb, switchWeb } from "./web.ts"

const content = fixtureTexts("fixtures/prototype/snapshot.json", "fixtures/review-flows/batch/batch.ts")
const test = seededTest(async url => seedBatch(url, await batchUpload()), batch.clock)
test.describe.configure({ mode: "parallel" })

for (const mode of modes) {
  for (const scene of scenes) {
    const name = scene.replace(/\.png$/, "")
    test(name + " " + mode, async ({ page, deskUrl }) => {
      await prepareWeb(page, deskUrl, mode, batch.clock)
      await page.goto(deskUrl)
      await play(page, scene, initial(mode))
      await switchWeb(page, deskUrl, mode)
      await checkScreen(page, name, mode, content)
    })
  }
}
