import { config } from "@easter-review-desk/browser-harness/config"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { defineConfig } from "@playwright/test"

export const regionalOptions = Object.freeze({ locale: config.rendering.locale, timezoneId: config.rendering.timezoneId })
export const screenshotAnimations = config.rendering.animations

export default defineConfig({
  testDir: config.playwright.testDir,
  outputDir: join(tmpdir(), config.playwright.outputDirectoryName),
  snapshotPathTemplate: config.playwright.snapshotPathTemplate,
  retries: config.playwright.retries,
  updateSnapshots: config.playwright.updateSnapshots,
  ...(config.playwright.workers === undefined ? {} : { workers: config.playwright.workers }),
  reporter: [[config.playwright.reporter]],
  use: {
    browserName: config.rendering.browserName,
    headless: config.rendering.headless,
    ...config.browser,
    ...regionalOptions,
  },
  expect: {
    toHaveScreenshot: {
      animations: screenshotAnimations,
      caret: config.caret,
      maxDiffPixels: config.rendering.maxDiffPixels,
      scale: config.rendering.scale,
      threshold: config.rendering.threshold,
    },
    toMatchSnapshot: {
      maxDiffPixels: config.rendering.maxDiffPixels,
      threshold: config.rendering.threshold,
    },
  },
})
