import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { settings } from "./config.ts"
import { exercise, ready } from "./desk-submissions-events.ts"
import { compareDeskScreen } from "./shared-controls.ts"

const launchArguments = [settings.controlRasterizationFlag]
test.use({ launchOptions: { args: launchArguments } })
test.describe.configure({ mode: "parallel" })

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test("desk submissions matches the original in both clients in " + language + " " + mode, async ({ page }) => {
      await compareDeskScreen(
        page, language, mode, "desk-submissions",
        target => ready(target, language), target => exercise(target, language), launchArguments,
      )
    })
  }
}
