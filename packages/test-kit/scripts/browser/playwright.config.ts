import { resolve } from "node:path"
import { defineConfig } from "@playwright/test"
import base from "../../playwright.config.ts"
import { config } from "@easter-review-desk/browser-harness/config"

const slot = process.env.TEST_PARALLEL_INDEX
if (slot !== undefined) {
  const display = process.env[`REVIEW_DESK_DISPLAY_${slot}`]
  if (!display) throw new Error(`No display assigned to Playwright worker ${slot}`)
  process.env.DISPLAY = display
}

// Playwright resolves both paths relative to this config, not the imported one.
const kit = resolve(import.meta.dirname, "../..")
export default defineConfig({
  ...base,
  globalSetup: "../../../../scripts/browser/global-setup.mts",
  testDir: resolve(kit, config.playwright.testDir),
  snapshotPathTemplate: resolve(kit, config.playwright.snapshotPathTemplate),
})
