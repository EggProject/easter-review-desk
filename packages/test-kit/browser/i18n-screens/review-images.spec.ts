import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { expect, type Page } from "@playwright/test"
import { settings } from "./config.ts"
import { exerciseImages } from "./review-images-events.ts"
import { compareReviewScreen } from "./shared-controls.ts"

const launchArguments = [settings.controlRasterizationFlag]
test.describe.configure({ mode: "parallel" })

async function ready(page: Page) {
  await expect(page.getByTestId("image-shot")).toHaveCount(2)
}

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test("images match the original in both clients in " + language + " " + mode, async () => {
      await compareReviewScreen(language, mode, "images", ready, target => exerciseImages(target, language), launchArguments)
    })
  }
}
