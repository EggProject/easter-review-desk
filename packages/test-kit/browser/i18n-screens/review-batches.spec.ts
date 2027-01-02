import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { expect, type Page } from "@playwright/test"
import { settings } from "./config.ts"
import { exerciseBatches } from "./review-batches-events.ts"
import { compareReviewScreen } from "./shared-controls.ts"

const launchArguments = [settings.controlRasterizationFlag]
test.describe.configure({ mode: "parallel" })

async function ready(page: Page) {
  await expect(page.locator("[data-batch-detail] [data-frame-id]")).toHaveAttribute("data-frame-id", "checkout")
}

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test("batches match the original in both clients in " + language + " " + mode, async () => {
      await compareReviewScreen(language, mode, "batches", ready, target => exerciseBatches(target, language), launchArguments)
    })
  }
}
